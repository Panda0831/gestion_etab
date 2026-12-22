import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateProfesseurMatiereDto } from './dto/create-professeur-matiere.dto';
import { UpdateProfesseurMatiereDto } from './dto/update-professeur-matiere.dto';

const INCLUDE = {
  professeur: {
    select: { id: true, nom: true, prenom: true, email: true },
  },
  matiere: true,
} as const;

@Injectable()
export class ProfesseurMatiereService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertValid(
    etablissementId: string,
    data: { professeurId: string; matiereId: string },
    excludeId?: string,
  ) {
    const [professeur, matiere] = await Promise.all([
      this.prisma.utilisateur.findFirst({
        where: {
          id: data.professeurId,
          etablissementId,
          role: 'PROFESSEUR',
        },
      }),
      this.prisma.matiere.findFirst({
        where: { id: data.matiereId, etablissementId },
      }),
    ]);

    if (!professeur) {
      throw new BadRequestException(
        'Professeur introuvable dans cet établissement',
      );
    }
    if (!matiere) {
      throw new BadRequestException(
        'Matière introuvable dans cet établissement',
      );
    }

    const existante = await this.prisma.professeurMatiere.findFirst({
      where: {
        professeurId: data.professeurId,
        matiereId: data.matiereId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    if (existante) {
      throw new ConflictException(
        `Ce professeur est déjà affecté à la matière ${matiere.nom}`,
      );
    }
  }

  async create(
    createProfesseurMatiereDto: CreateProfesseurMatiereDto,
    etablissementId?: string,
  ) {
    if (!etablissementId) {
      throw new BadRequestException('Établissement requis');
    }
    await this.assertValid(etablissementId, createProfesseurMatiereDto);
    return this.prisma.professeurMatiere.create({
      data: createProfesseurMatiereDto,
      include: INCLUDE,
    });
  }

  findAll(
    etablissementId?: string,
    filters?: { professeurId?: string; matiereId?: string },
  ) {
    return this.prisma.professeurMatiere.findMany({
      where: {
        ...(etablissementId ? { matiere: { etablissementId } } : {}),
        ...(filters?.professeurId ? { professeurId: filters.professeurId } : {}),
        ...(filters?.matiereId ? { matiereId: filters.matiereId } : {}),
      },
      include: INCLUDE,
      orderBy: [
        { professeur: { nom: 'asc' } },
        { matiere: { nom: 'asc' } },
      ],
    });
  }

  async findOne(id: string, etablissementId?: string) {
    const item = await this.prisma.professeurMatiere.findUnique({
      where: { id },
      include: INCLUDE,
    });
    if (
      !item ||
      (etablissementId && item.matiere.etablissementId !== etablissementId)
    ) {
      throw new NotFoundException(`Affectation avec ID ${id} non trouvée`);
    }
    return item;
  }

  async update(
    id: string,
    updateProfesseurMatiereDto: UpdateProfesseurMatiereDto,
    etablissementId?: string,
  ) {
    const existing = await this.findOne(id, etablissementId);
    const data = {
      professeurId:
        updateProfesseurMatiereDto.professeurId ?? existing.professeurId,
      matiereId: updateProfesseurMatiereDto.matiereId ?? existing.matiereId,
    };
    await this.assertValid(existing.matiere.etablissementId, data, id);
    return this.prisma.professeurMatiere.update({
      where: { id },
      data,
      include: INCLUDE,
    });
  }

  async remove(id: string, etablissementId?: string) {
    await this.findOne(id, etablissementId);
    return this.prisma.professeurMatiere.delete({ where: { id } });
  }
}
