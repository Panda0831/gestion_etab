import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur, StatutInscription } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';
import {
  allouerMatriculeDansTransaction,
  estMatriculeAAttribuer,
} from './eleve-matricule.util';

/** Sélection publique d'un utilisateur : exclut explicitement le hash `motDePasse`. */
export const SELECT_UTILISATEUR_SANS_MDP = {
  id: true,
  etablissementId: true,
  email: true,
  nom: true,
  prenom: true,
  telephone: true,
  role: true,
  actif: true,
  derniereConnexion: true,
  createdAt: true,
} satisfies Prisma.UtilisateurSelect;

@Injectable()
export class EleveService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Crée un dossier élève (parcours public d'inscription en ligne).
   * - Le compte lié doit exister, avoir le rôle `ELEVE` et ne pas déjà posséder de dossier.
   * - Le matricule est généré par le serveur (séquence verrouillée par établissement/année).
   * - Le statut initial est toujours `EN_ATTENTE` (impossible de s'auto-valider).
   */
  async create(createEleveDto: CreateEleveDto) {
    const utilisateur = await this.prisma.utilisateur.findUnique({
      where: { id: createEleveDto.utilisateurId },
    });
    if (!utilisateur) {
      throw new NotFoundException('Utilisateur associé introuvable');
    }
    if (utilisateur.role !== RoleUtilisateur.ELEVE) {
      throw new BadRequestException(
        'Le dossier élève doit être rattaché à un compte ayant le rôle ELEVE',
      );
    }

    const existant = await this.prisma.eleve.findUnique({
      where: { utilisateurId: utilisateur.id },
      select: { id: true },
    });
    if (existant) {
      throw new ConflictException(
        'Un dossier élève existe déjà pour cet utilisateur',
      );
    }

    await this.verifierClasseEtParentDuDossier(
      createEleveDto.classeId,
      createEleveDto.parentId,
      utilisateur.etablissementId,
    );

    return this.prisma.$transaction(async (tx) => {
      const matricule = await allouerMatriculeDansTransaction(
        tx,
        utilisateur.etablissementId,
      );
      return tx.eleve.create({
        data: {
          utilisateurId: utilisateur.id,
          classeId: createEleveDto.classeId || null,
          parentId: createEleveDto.parentId || null,
          matricule,
          dateNaissance: createEleveDto.dateNaissance
            ? new Date(createEleveDto.dateNaissance)
            : null,
          lieuNaissance: createEleveDto.lieuNaissance || null,
          sexe: createEleveDto.sexe ?? null,
          statutInscription: StatutInscription.EN_ATTENTE,
        },
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
          parent: true,
        },
      });
    });
  }

  private async verifierClasseEtParentDuDossier(
    classeId: string | undefined,
    parentId: string | undefined,
    etablissementId: string,
  ) {
    if (classeId) {
      const classe = await this.prisma.classe.findUnique({
        where: { id: classeId },
        include: { niveau: true },
      });
      if (!classe || classe.niveau?.etablissementId !== etablissementId) {
        throw new BadRequestException(
          'La classe sélectionnée n’appartient pas à l’établissement de l’élève',
        );
      }
    }

    if (parentId) {
      const parent = await this.prisma.parent.findUnique({
        where: { id: parentId },
        include: { utilisateur: true },
      });
      if (!parent || parent.utilisateur?.etablissementId !== etablissementId) {
        throw new BadRequestException(
          'Le parent sélectionné n’appartient pas à l’établissement de l’élève',
        );
      }
    }
  }

  findEnfants(user: JwtPayload) {
    return this.prisma.eleve.findMany({
      where: {
        parent: { utilisateurId: user.sub },
        utilisateur: { etablissementId: user.etablissementId },
      },
      include: {
        utilisateur: {
          select: { id: true, nom: true, prenom: true },
        },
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
    etablissementId?: string,
  ) {
    const pageValide =
      Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
    const limitValide =
      Number.isFinite(limit) && limit >= 1
        ? Math.min(Math.floor(limit), 100)
        : 6;
    const skip = (pageValide - 1) * limitValide;

    const where: Prisma.EleveWhereInput = {};

    if (etablissementId || search) {
      where.utilisateur = {
        ...(etablissementId ? { etablissementId } : {}),
        ...(search
          ? {
              OR: [
                { nom: { contains: search, mode: 'insensitive' } },
                { prenom: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
    }

    if (classeId) {
      where.classeId = classeId;
    }

    if (statutInscription) {
      if (
        !Object.values(StatutInscription).includes(
          statutInscription as StatutInscription,
        )
      ) {
        throw new BadRequestException(
          'Le statut d’inscription fourni est invalide',
        );
      }
      where.statutInscription = statutInscription as StatutInscription;
    }

    const [data, total] = await Promise.all([
      this.prisma.eleve.findMany({
        where,
        skip,
        take: limitValide,
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
          parent: true,
        },
        orderBy: { utilisateur: { nom: 'asc' } },
      }),
      this.prisma.eleve.count({ where }),
    ]);

    return {
      data,
      total,
      page: pageValide,
      limit: limitValide,
      totalPages: Math.ceil(total / limitValide),
    };
  }

  /**
   * Liste les demandes en attente **strictement scopées** à l'établissement du JWT.
   * Le paramètre de requête `etablissementId` ne permet jamais d'accéder à un autre établissement.
   */
  async findAdmissions(user: JwtPayload, etablissementIdParam?: string) {
    const etablissementId = user.etablissementId || etablissementIdParam;
    const admissions = await this.prisma.eleve.findMany({
      where: {
        statutInscription: 'EN_ATTENTE',
        ...(etablissementId ? { utilisateur: { etablissementId } } : {}),
      },
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: true,
        parent: {
          include: { utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP } },
        },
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
      dateNaissance: eleve.dateNaissance
        ? eleve.dateNaissance.toISOString().slice(0, 10)
        : null,
      matricule: eleve.matricule,
      statut: eleve.statutInscription,
      motifRefus: eleve.motifRefus,
      classeId: eleve.classeId,
      createdAt: eleve.utilisateur.createdAt.toISOString(),
    }));
  }

  /**
   * Valide une demande d'admission et affecte l'élève à une classe du même établissement.
   * - Le matricule existant est conservé ; s'il est absent ou figé (`3350`), un matricule auto est alloué.
   * - `motifRefus` est effacé et le statut passe à `INSCRIT`.
   * - La mise à jour conditionnelle (`updateMany` sur `EN_ATTENTE`) empêche toute double validation concurrente.
   */
  async validerInscription(id: string, classeId: string, user: JwtPayload) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: { utilisateur: true },
    });
    if (!eleve || eleve.utilisateur?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    }

    const classe = await this.prisma.classe.findUnique({
      where: { id: classeId },
      include: { niveau: true },
    });
    if (!classe || classe.niveau?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Classe ${classeId} introuvable`);
    }

    return this.prisma.$transaction(async (tx) => {
      const matricule = estMatriculeAAttribuer(eleve.matricule)
        ? await allouerMatriculeDansTransaction(tx, user.etablissementId)
        : eleve.matricule;

      const resultat = await tx.eleve.updateMany({
        where: { id, statutInscription: StatutInscription.EN_ATTENTE },
        data: {
          classeId,
          statutInscription: StatutInscription.INSCRIT,
          motifRefus: null,
          matricule,
        },
      });
      if (resultat.count === 0) {
        throw new BadRequestException(
          'Seule une demande d’inscription en attente peut être validée',
        );
      }

      const updated = await tx.eleve.findUniqueOrThrow({
        where: { id },
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
        },
      });

      return {
        ...updated,
        message: `Élève inscrit et affecté à la classe ${classe.nom}`,
      };
    });
  }

  /**
   * Refuse une demande d'admission avec un motif obligatoire (statut `NON_INSCRIT` + `motifRefus`).
   */
  async refuserInscription(id: string, motif: string, user: JwtPayload) {
    const motifNettoye = (motif ?? '').trim();
    if (!motifNettoye) {
      throw new BadRequestException('Le motif du refus est obligatoire');
    }
    if (motifNettoye.length > 1000) {
      throw new BadRequestException(
        'Le motif du refus ne doit pas dépasser 1000 caractères',
      );
    }

    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: { utilisateur: true },
    });
    if (!eleve || eleve.utilisateur?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    }

    return this.prisma.$transaction(async (tx) => {
      const resultat = await tx.eleve.updateMany({
        where: { id, statutInscription: StatutInscription.EN_ATTENTE },
        data: {
          statutInscription: StatutInscription.NON_INSCRIT,
          motifRefus: motifNettoye,
        },
      });
      if (resultat.count === 0) {
        throw new BadRequestException(
          'Seule une demande d’inscription en attente peut être refusée',
        );
      }

      const updated = await tx.eleve.findUniqueOrThrow({
        where: { id },
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
        },
      });

      return {
        ...updated,
        message: 'La demande d’inscription a été refusée',
      };
    });
  }

  async findOne(id: string, etablissementId?: string) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: true,
        parent: true,
      },
    });
    if (
      !eleve ||
      (etablissementId !== undefined &&
        eleve.utilisateur?.etablissementId !== etablissementId)
    ) {
      throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    }
    return eleve;
  }

  async update(
    id: string,
    updateEleveDto: UpdateEleveDto,
    etablissementId?: string,
  ) {
    const existant = await this.findOne(id, etablissementId);

    if (updateEleveDto.classeId) {
      const classe = await this.prisma.classe.findUnique({
        where: { id: updateEleveDto.classeId },
        include: { niveau: true },
      });
      if (
        !classe ||
        classe.niveau?.etablissementId !== existant.utilisateur.etablissementId
      ) {
        throw new BadRequestException(
          'La classe sélectionnée n’appartient pas à l’établissement de l’élève',
        );
      }
    }

    const data: Prisma.EleveUpdateInput = {};
    if (updateEleveDto.classeId !== undefined) {
      data.classe = updateEleveDto.classeId
        ? { connect: { id: updateEleveDto.classeId } }
        : { disconnect: true };
    }
    if (updateEleveDto.lieuNaissance !== undefined) {
      data.lieuNaissance = updateEleveDto.lieuNaissance;
    }
    if (updateEleveDto.sexe !== undefined) {
      data.sexe = updateEleveDto.sexe;
    }
    if (updateEleveDto.dateNaissance !== undefined) {
      data.dateNaissance = updateEleveDto.dateNaissance
        ? new Date(updateEleveDto.dateNaissance)
        : null;
    }

    return this.prisma.eleve.update({
      where: { id },
      data,
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: true,
        parent: true,
      },
    });
  }

  async remove(id: string, etablissementId?: string) {
    await this.findOne(id, etablissementId);
    return this.prisma.eleve.delete({ where: { id } });
  }

  async findByUserId(userId: string, etablissementId?: string) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { utilisateurId: userId },
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: { include: { niveau: true } },
      },
    });
    if (
      !eleve ||
      (etablissementId !== undefined &&
        eleve.utilisateur?.etablissementId !== etablissementId)
    ) {
      throw new NotFoundException(`Aucun élève pour l'utilisateur ${userId}`);
    }
    return eleve;
  }
}
