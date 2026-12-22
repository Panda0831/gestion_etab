import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JourSemaine } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateEmploiDuTempDto } from './dto/create-emploi-du-temp.dto';
import { UpdateEmploiDuTempDto } from './dto/update-emploi-du-temp.dto';

const TIME_BASE = '1970-01-01T';

const JOUR_LIBELLE: Record<JourSemaine, string> = {
  LUNDI: 'lundi',
  MARDI: 'mardi',
  MERCREDI: 'mercredi',
  JEUDI: 'jeudi',
  VENDREDI: 'vendredi',
  SAMEDI: 'samedi',
};

interface CreneauData {
  classeId: string;
  matiereId: string;
  professeurId?: string | null;
  jour: JourSemaine;
  heureDebut: string;
  heureFin: string;
  salle?: string | null;
}

function toTimeDate(hhmm: string): Date {
  return new Date(`${TIME_BASE}${hhmm}:00.000Z`);
}

function toHHmm(value: Date | string): string {
  return typeof value === 'string'
    ? value.slice(11, 16)
    : value.toISOString().slice(11, 16);
}

function toMinutes(hhmm: string): number {
  const [heures, minutes] = hhmm.split(':').map(Number);
  return heures * 60 + minutes;
}

@Injectable()
export class EmploiDuTempsService {
  constructor(private readonly prisma: PrismaService) {}

  private normalize(data: Partial<CreneauData>): Partial<CreneauData> {
    return {
      ...data,
      ...(data.salle !== undefined
        ? { salle: data.salle?.trim() || null }
        : {}),
      ...(data.professeurId !== undefined
        ? { professeurId: data.professeurId || null }
        : {}),
    };
  }

  private format(item: any) {
    return {
      ...item,
      heureDebut: toHHmm(item.heureDebut),
      heureFin: toHHmm(item.heureFin),
    };
  }

  private assertValidInterval(data: { heureDebut: string; heureFin: string }) {
    if (toMinutes(data.heureFin) <= toMinutes(data.heureDebut)) {
      throw new BadRequestException(
        "L'heure de fin doit être postérieure à l'heure de début",
      );
    }
  }

  private async assertReferences(
    etablissementId: string,
    data: { classeId: string; matiereId: string; professeurId?: string | null },
  ) {
    const [classe, matiere] = await Promise.all([
      this.prisma.classe.findFirst({
        where: { id: data.classeId, niveau: { etablissementId } },
      }),
      this.prisma.matiere.findFirst({
        where: { id: data.matiereId, etablissementId },
      }),
    ]);

    if (!classe) {
      throw new BadRequestException(
        'Classe introuvable dans cet établissement',
      );
    }
    if (!matiere) {
      throw new BadRequestException(
        'Matière introuvable dans cet établissement',
      );
    }
    if (data.professeurId) {
      const professeur = await this.prisma.utilisateur.findFirst({
        where: {
          id: data.professeurId,
          etablissementId,
          role: 'PROFESSEUR',
        },
      });
      if (!professeur) {
        throw new BadRequestException(
          'Professeur introuvable dans cet établissement',
        );
      }
    }
  }

  private async assertNoConflict(
    etablissementId: string,
    data: CreneauData,
    excludeId?: string,
  ) {
    const conflits = await this.prisma.emploiDuTemps.findMany({
      where: {
        etablissementId,
        jour: data.jour,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        heureDebut: { lt: toTimeDate(data.heureFin) },
        heureFin: { gt: toTimeDate(data.heureDebut) },
        OR: [
          { classeId: data.classeId },
          ...(data.professeurId
            ? [{ professeurId: data.professeurId }]
            : []),
          ...(data.salle
            ? [
                {
                  salle: {
                    equals: data.salle,
                    mode: 'insensitive' as const,
                  },
                },
              ]
            : []),
        ],
      },
      include: { classe: true, matiere: true },
    });

    if (conflits.length === 0) return;

    const c = conflits[0];
    let ressource = `la classe ${c.classe.nom}`;
    if (c.classeId !== data.classeId) {
      ressource = data.professeurId && c.professeurId === data.professeurId
        ? 'ce professeur'
        : `la salle ${c.salle}`;
    }

    throw new ConflictException(
      `Conflit d'emploi du temps : ${ressource} est déjà occupé(e) le ${JOUR_LIBELLE[data.jour]} de ${toHHmm(c.heureDebut)} à ${toHHmm(c.heureFin)} (${c.matiere.nom})`,
    );
  }

  async create(
    createEmploiDuTempDto: CreateEmploiDuTempDto,
    etablissementId?: string,
  ) {
    if (!etablissementId) {
      throw new BadRequestException('Établissement requis');
    }
    const data = this.normalize(createEmploiDuTempDto) as CreneauData;
    this.assertValidInterval(data);
    await this.assertReferences(etablissementId, data);
    await this.assertNoConflict(etablissementId, data);

    const created = await this.prisma.emploiDuTemps.create({
      data: {
        etablissementId,
        classeId: data.classeId,
        matiereId: data.matiereId,
        professeurId: data.professeurId ?? null,
        jour: data.jour,
        heureDebut: toTimeDate(data.heureDebut),
        heureFin: toTimeDate(data.heureFin),
        salle: data.salle ?? null,
      },
      include: {
        classe: { include: { niveau: true } },
        matiere: true,
        professeur: { select: { id: true, nom: true, prenom: true } },
      },
    });
    return this.format(created);
  }

  async findAll(
    etablissementId?: string,
    filters?: {
      classeId?: string;
      professeurId?: string;
      jour?: JourSemaine;
    },
  ) {
    if (filters?.jour && !(filters.jour in JOUR_LIBELLE)) {
      throw new BadRequestException('Jour de la semaine invalide');
    }
    const items = await this.prisma.emploiDuTemps.findMany({
      where: {
        ...(etablissementId ? { etablissementId } : {}),
        ...(filters?.classeId ? { classeId: filters.classeId } : {}),
        ...(filters?.professeurId ? { professeurId: filters.professeurId } : {}),
        ...(filters?.jour ? { jour: filters.jour } : {}),
      },
      include: {
        classe: { include: { niveau: true } },
        matiere: true,
        professeur: { select: { id: true, nom: true, prenom: true } },
      },
      orderBy: [{ jour: 'asc' }, { heureDebut: 'asc' }],
    });
    return items.map((item) => this.format(item));
  }

  async findOne(id: string, etablissementId?: string) {
    const item = await this.prisma.emploiDuTemps.findUnique({
      where: { id },
      include: {
        classe: { include: { niveau: true } },
        matiere: true,
        professeur: { select: { id: true, nom: true, prenom: true } },
      },
    });
    if (!item || (etablissementId && item.etablissementId !== etablissementId)) {
      throw new NotFoundException(`Créneau avec ID ${id} non trouvé`);
    }
    return this.format(item);
  }

  async update(
    id: string,
    updateEmploiDuTempDto: UpdateEmploiDuTempDto,
    etablissementId?: string,
  ) {
    const existing = await this.findOne(id, etablissementId);
    const data = this.normalize({
      classeId: existing.classeId,
      matiereId: existing.matiereId,
      professeurId: existing.professeurId,
      jour: existing.jour,
      heureDebut: existing.heureDebut,
      heureFin: existing.heureFin,
      salle: existing.salle,
      ...updateEmploiDuTempDto,
    }) as CreneauData;

    this.assertValidInterval(data);
    await this.assertReferences(existing.etablissementId, data);
    await this.assertNoConflict(existing.etablissementId, data, id);

    const updated = await this.prisma.emploiDuTemps.update({
      where: { id },
      data: {
        classeId: data.classeId,
        matiereId: data.matiereId,
        professeurId: data.professeurId ?? null,
        jour: data.jour,
        heureDebut: toTimeDate(data.heureDebut),
        heureFin: toTimeDate(data.heureFin),
        salle: data.salle ?? null,
      },
      include: {
        classe: { include: { niveau: true } },
        matiere: true,
        professeur: { select: { id: true, nom: true, prenom: true } },
      },
    });
    return this.format(updated);
  }

  async remove(id: string, etablissementId?: string) {
    await this.findOne(id, etablissementId);
    return this.prisma.emploiDuTemps.delete({ where: { id } });
  }
}
