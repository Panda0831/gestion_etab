import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Periode, Prisma, RoleUtilisateur } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { GenererBulletinsDto } from './dto/generer-bulletins.dto';
import { UpdateBulletinDto } from './dto/update-bulletin.dto';

const BULLETIN_INCLUDE = {
  eleve: {
    select: {
      id: true,
      matricule: true,
      classeId: true,
      utilisateur: { select: { id: true, nom: true, prenom: true, email: true } },
    },
  },
  details: {
    include: {
      note: {
        include: {
          evaluation: {
            select: {
              id: true,
              titre: true,
              type: true,
              coefficient: true,
              periode: true,
              numeroPeriode: true,
              matiereId: true,
              matiere: { select: { id: true, nom: true, coefficient: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.BulletinInclude;

export interface NoteEvaluation {
  valeur: number | string | Prisma.Decimal;
  appreciation?: string | null;
  evaluation: {
    matiereId: string;
    coefficient: number | string | Prisma.Decimal;
    matiere: { id: string; nom: string; coefficient: number | string | Prisma.Decimal };
  };
}

export const arrondir = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/** Moyenne pondérée par les coefficients des évaluations d'une matière. */
export const calculerMoyenneMatiere = (items: NoteEvaluation[]): number => {
  let totalPondere = 0;
  let totalCoefficients = 0;
  items.forEach((item) => {
    const coef = Number(item.evaluation.coefficient);
    totalPondere += Number(item.valeur) * coef;
    totalCoefficients += coef;
  });
  return totalCoefficients > 0 ? arrondir(totalPondere / totalCoefficients) : 0;
};

/** Moyenne générale pondérée par les coefficients des matières. */
export const calculerMoyenneGenerale = (
  matieres: { moyenne: number; coefficient: number }[],
): number => {
  let totalPondere = 0;
  let totalCoefficients = 0;
  matieres.forEach((m) => {
    totalPondere += m.moyenne * m.coefficient;
    totalCoefficients += m.coefficient;
  });
  return totalCoefficients > 0 ? arrondir(totalPondere / totalCoefficients) : 0;
};

export const determinerMention = (moyenne: number, seuilRattrapage = 10): string => {
  if (moyenne >= 16) return 'Très bien';
  if (moyenne >= 14) return 'Bien';
  if (moyenne >= 12) return 'Assez bien';
  if (moyenne >= seuilRattrapage) return 'Passable';
  return 'Rattrapage';
};

@Injectable()
export class BulletinService {
  constructor(private readonly prisma: PrismaService) {}

  private scope(user: JwtPayload): Prisma.BulletinWhereInput {
    return {
      eleve: {
        utilisateur: { etablissementId: user.etablissementId },
        ...(user.role === RoleUtilisateur.ELEVE
          ? { utilisateurId: user.sub }
          : {}),
        ...(user.role === RoleUtilisateur.PARENT
          ? { parent: { utilisateurId: user.sub } }
          : {}),
      },
    };
  }

  private assertGenerationRole(user: JwtPayload) {
    if (
      user.role !== RoleUtilisateur.DIRECTEUR &&
      user.role !== RoleUtilisateur.PROFESSEUR
    ) {
      throw new ForbiddenException(
        'Seul le directeur ou un professeur peut générer des bulletins',
      );
    }
  }

  async generate(dto: GenererBulletinsDto, user: JwtPayload) {
    this.assertGenerationRole(user);

    const classe = await this.prisma.classe.findUnique({
      where: { id: dto.classeId },
      include: { niveau: { select: { etablissementId: true } } },
    });
    if (!classe || classe.niveau.etablissementId !== user.etablissementId) {
      throw new NotFoundException(
        `Classe ${dto.classeId} introuvable dans cet établissement`,
      );
    }

    const [eleves, evaluations, parametre] = await Promise.all([
      this.prisma.eleve.findMany({
        where: {
          classeId: dto.classeId,
          statutInscription: 'INSCRIT',
          utilisateur: { etablissementId: user.etablissementId },
        },
        include: {
          utilisateur: { select: { id: true, nom: true, prenom: true } },
        },
        orderBy: { utilisateur: { nom: 'asc' } },
      }),
      this.prisma.evaluation.findMany({
        where: {
          classeId: dto.classeId,
          periode: dto.periode as Periode,
          numeroPeriode: dto.numeroPeriode,
          classe: { niveau: { etablissementId: user.etablissementId } },
        },
        include: {
          matiere: { select: { id: true, nom: true, coefficient: true } },
          notes: true,
        },
      }),
      this.prisma.parametreNotation.findUnique({
        where: { etablissementId: user.etablissementId },
      }),
    ]);

    const seuil = Number(parametre?.seuilRattrapage ?? 10);

    const results = eleves.map((eleve) => {
      const notes = evaluations.flatMap((ev) =>
        ev.notes
          .filter((n) => n.eleveId === eleve.id)
          .map((n) => ({ ...n, evaluation: ev })),
      ) as unknown as (NoteEvaluation & { id: string })[];

      const matieresMap = new Map<
        string,
        { matiereId: string; nom: string; coefficient: number; items: NoteEvaluation[] }
      >();
      notes.forEach((item) => {
        const matiereId = item.evaluation.matiereId;
        const current = matieresMap.get(matiereId) ?? {
          matiereId,
          nom: item.evaluation.matiere.nom,
          coefficient: Number(item.evaluation.matiere.coefficient),
          items: [],
        };
        current.items.push(item);
        matieresMap.set(matiereId, current);
      });

      const matieres = [...matieresMap.values()].map((m) => ({
        matiereId: m.matiereId,
        nom: m.nom,
        coefficient: m.coefficient,
        moyenne: calculerMoyenneMatiere(m.items),
      }));
      return {
        eleveId: eleve.id,
        notes,
        matieres,
        moyenneGenerale: calculerMoyenneGenerale(matieres),
      };
    });

    // Rang dans la classe (les égalités partagent le même rang).
    const sorted = [...results].sort(
      (a, b) => b.moyenneGenerale - a.moyenneGenerale,
    );
    const rangParEleve = new Map<string, number>();
    sorted.forEach((item, index) => {
      if (
        index === 0 ||
        item.moyenneGenerale !== sorted[index - 1].moyenneGenerale
      ) {
        rangParEleve.set(item.eleveId, index + 1);
      } else {
        rangParEleve.set(item.eleveId, rangParEleve.get(sorted[index - 1].eleveId)!);
      }
    });

    const bulletins: any[] = [];
    for (const item of results) {
      const moyenne = item.moyenneGenerale;
      const bulletin = await this.prisma.bulletin.upsert({
        where: {
          eleveId_periode_numeroPeriode_anneeScolaire: {
            eleveId: item.eleveId,
            periode: dto.periode as Periode,
            numeroPeriode: dto.numeroPeriode,
            anneeScolaire: dto.anneeScolaire,
          },
        },
        create: {
          eleveId: item.eleveId,
          periode: dto.periode as Periode,
          numeroPeriode: dto.numeroPeriode,
          anneeScolaire: dto.anneeScolaire,
          moyenneGenerale: moyenne,
          rang: rangParEleve.get(item.eleveId) ?? null,
          mention: determinerMention(moyenne, seuil),
        },
        update: {
          moyenneGenerale: moyenne,
          rang: rangParEleve.get(item.eleveId) ?? null,
          mention: determinerMention(moyenne, seuil),
        },
      });

      await this.prisma.bulletinDetail.deleteMany({
        where: { bulletinId: bulletin.id },
      });
      if (item.notes.length) {
        await this.prisma.bulletinDetail.createMany({
          data: item.notes.map((note) => ({
            bulletinId: bulletin.id,
            noteId: note.id,
            moyenneMatiere:
              item.matieres.find(
                (m) => m.matiereId === note.evaluation.matiereId,
              )?.moyenne ?? 0,
            coefficient: Number(note.evaluation.matiere.coefficient),
          })),
        });
      }
      bulletins.push(bulletin);
    }

    return {
      count: bulletins.length,
      periode: dto.periode,
      numeroPeriode: dto.numeroPeriode,
      anneeScolaire: dto.anneeScolaire,
      bulletins,
    };
  }

  findAll(user: JwtPayload) {
    return this.prisma.bulletin.findMany({
      where: this.scope(user),
      include: BULLETIN_INCLUDE,
      orderBy: [{ anneeScolaire: 'desc' }, { dateGeneration: 'desc' }],
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.bulletin.findFirst({
      where: { id, ...this.scope(user) },
      include: BULLETIN_INCLUDE,
    });
    if (!item) {
      throw new NotFoundException(`Bulletin avec ID ${id} non trouvé`);
    }
    return item;
  }

  async getPdfData(id: string, user: JwtPayload) {
    const bulletin = await this.findOne(id, user);
    const etablissement = await this.prisma.etablissement.findUnique({
      where: { id: user.etablissementId },
      select: { nom: true },
    });
    return { bulletin, etablissementNom: etablissement?.nom ?? '' };
  }

  async update(id: string, dto: UpdateBulletinDto, user: JwtPayload) {
    this.assertGenerationRole(user);
    await this.findOne(id, user);
    return this.prisma.bulletin.update({
      where: { id },
      data: dto as any,
      include: BULLETIN_INCLUDE,
    });
  }

  async remove(id: string, user: JwtPayload) {
    this.assertGenerationRole(user);
    await this.findOne(id, user);
    return this.prisma.bulletin.delete({ where: { id } });
  }
}
