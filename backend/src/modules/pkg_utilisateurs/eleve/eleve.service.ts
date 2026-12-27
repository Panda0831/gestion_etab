import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';

@Injectable()
export class EleveService {
  constructor(private readonly prisma: PrismaService) {}

  create(createEleveDto: CreateEleveDto) {
    return this.prisma.eleve.create({
      data: {
        ...createEleveDto,
        dateNaissance: createEleveDto.dateNaissance
          ? new Date(createEleveDto.dateNaissance)
          : undefined,
      },
    });
  }

  findEnfants(user: JwtPayload) {
    return this.prisma.eleve.findMany({
      where: {
        parent: { utilisateurId: user.sub },
        utilisateur: { etablissementId: user.etablissementId },
      },
      include: {
        utilisateur: { select: { id: true, nom: true, prenom: true } },
        classe: {
          select: {
            id: true,
            nom: true,
            anneeScolaire: true,
            niveau: { select: { id: true, nom: true } },
          },
        },
      },
      orderBy: { utilisateur: { nom: 'asc' } },
    });
  }

  async findAll(
    page: number = 1,
    limit: number = 6,
    search?: string,
    classeId?: string,
    statutInscription?: string,
  ) {
    const skip = (page - 1) * limit;

    const where: any = {};

    if (search) {
      where.utilisateur = {
        OR: [
          { nom: { contains: search, mode: "insensitive" } },
          { prenom: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
        ],
      };
    }

    if (classeId) {
      where.classeId = classeId;
    }

    if (statutInscription) {
      where.statutInscription = statutInscription;
    }

    const [data, total] = await Promise.all([
      this.prisma.eleve.findMany({
        where,
        skip,
        take: limit,
        include: { utilisateur: true, classe: true, parent: true },
        orderBy: { utilisateur: { nom: "asc" } },
      }),
      this.prisma.eleve.count({ where }),
    ]);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findAdmissions(etablissementId?: string) {
    const admissions = await this.prisma.eleve.findMany({
      where: {
        statutInscription: 'EN_ATTENTE',
        ...(etablissementId
          ? { utilisateur: { etablissementId } }
          : {}),
      },
      include: {
        utilisateur: true,
        classe: true,
        parent: { include: { utilisateur: true } },
      },
      orderBy: { matricule: 'desc' },
    });

    return admissions.map((eleve) => ({
      id: eleve.id,
      nom: eleve.utilisateur.nom,
      prenom: eleve.utilisateur.prenom,
      email: eleve.utilisateur.email,
      telephone: eleve.utilisateur.telephone,
      telephoneParent: eleve.parent?.utilisateur?.telephone ?? null,
      parentNom: eleve.parent
        ? `${eleve.parent.utilisateur.prenom} ${eleve.parent.utilisateur.nom}`
        : null,
      dateNaissance: eleve.dateNaissance?.toISOString().slice(0, 10) ?? null,
      matricule: eleve.matricule,
      statut: eleve.statutInscription,
      classeId: eleve.classeId,
      createdAt: new Date().toISOString(),
    }));
  }

  /** Valide une demande d'admission et affecte l'élève à une classe du même établissement. */
  async validerInscription(
    id: string,
    classeId: string,
    user: JwtPayload,
  ) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: { utilisateur: true },
    });
    if (!eleve || eleve.utilisateur?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    }
    if (eleve.statutInscription !== 'EN_ATTENTE') {
      throw new BadRequestException(
        'Seule une demande d’inscription en attente peut être validée',
      );
    }

    const classe = await this.prisma.classe.findUnique({
      where: { id: classeId },
      include: { niveau: true },
    });
    if (!classe || classe.niveau?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Classe ${classeId} introuvable`);
    }

    const updated = await this.prisma.eleve.update({
      where: { id },
      data: {
        classeId,
        statutInscription: 'INSCRIT',
      },
      include: { utilisateur: true, classe: true },
    });

    return {
      ...updated,
      message: `Élève inscrit et affecté à la classe ${classe.nom}`,
    };
  }

  async findOne(id: string) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: { utilisateur: true, classe: true, parent: true },
    });
    if (!eleve) throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    return eleve;
  }

  async update(id: string, updateEleveDto: UpdateEleveDto) {
    await this.findOne(id);
    return this.prisma.eleve.update({ where: { id }, data: updateEleveDto });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.eleve.delete({ where: { id } });
  }

  async findByUserId(userId: string) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { utilisateurId: userId },
      include: { classe: { include: { niveau: true } } },
    });
    if (!eleve) throw new NotFoundException(`Aucun élève pour l'utilisateur ${userId}`);
    return eleve;
  }
}
