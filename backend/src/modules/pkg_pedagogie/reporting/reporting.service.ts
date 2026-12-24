import { ForbiddenException, Injectable } from '@nestjs/common';
import { Periode, Prisma, RoleUtilisateur } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import {
  arrondir,
  calculerMoyenneGenerale,
  calculerMoyenneMatiere,
  NoteEvaluation,
} from '../bulletin/bulletin.service';
import { ReportingFiltersDto } from './dto/reporting-filters.dto';

export const arrondirTaux = (value: number): number =>
  Math.round((value + Number.EPSILON) * 10) / 10;

export const calculerTauxReussite = (
  moyennes: number[],
  seuil: number,
): number =>
  moyennes.length
    ? arrondirTaux(
        (moyennes.filter((m) => m >= seuil).length / moyennes.length) * 100,
      )
    : 0;

export interface NoteReporting extends NoteEvaluation {
  eleveId: string;
  evaluation: NoteEvaluation['evaluation'] & {
    periode: Periode;
    numeroPeriode: number;
    classeId: string;
    classe: { id: string; nom: string; niveau: { nom: string } };
  };
}

export interface MoyenneElevePeriode {
  eleveId: string;
  classeId: string;
  periode: Periode;
  numeroPeriode: number;
  moyenne: number;
}

/** Moyenne générale d'un élève sur une période, pondérée comme dans les bulletins. */
export const moyennesParElevePeriode = (
  notes: NoteReporting[],
): MoyenneElevePeriode[] => {
  const groupes = new Map<string, NoteReporting[]>();
  notes.forEach((note) => {
    const key = `${note.eleveId}|${note.evaluation.periode}|${note.evaluation.numeroPeriode}`;
    const list = groupes.get(key) ?? [];
    list.push(note);
    groupes.set(key, list);
  });

  return [...groupes.entries()].map(([key, items]) => {
    const [eleveId, periode, numeroPeriode] = key.split('|');
    const parMatiere = new Map<
      string,
      { coefficient: number; items: NoteEvaluation[] }
    >();
    items.forEach((item) => {
      const matiereId = item.evaluation.matiereId;
      const current = parMatiere.get(matiereId) ?? {
        coefficient: Number(item.evaluation.matiere.coefficient),
        items: [],
      };
      current.items.push(item);
      parMatiere.set(matiereId, current);
    });

    const matieres = [...parMatiere.values()].map((m) => ({
      coefficient: m.coefficient,
      moyenne: calculerMoyenneMatiere(m.items),
    }));

    return {
      eleveId,
      classeId: items[0].evaluation.classeId,
      periode: periode as Periode,
      numeroPeriode: Number(numeroPeriode),
      moyenne: calculerMoyenneGenerale(matieres),
    };
  });
};

interface AggRow {
  moyennes: number[];
  moyenne: number;
  tauxReussite: number;
}

const buildRow = (moyennes: number[], seuil: number): AggRow => ({
  moyennes,
  moyenne: moyennes.length
    ? arrondir(moyennes.reduce((sum, m) => sum + m, 0) / moyennes.length)
    : 0,
  tauxReussite: calculerTauxReussite(moyennes, seuil),
});

@Injectable()
export class ReportingService {
  constructor(private readonly prisma: PrismaService) {}

  async getReport(user: JwtPayload, filters: ReportingFiltersDto = {}) {
    if (user.role !== RoleUtilisateur.DIRECTEUR) {
      throw new ForbiddenException(
        'Le reporting pédagogique est réservé au directeur',
      );
    }

    const [notes, parametre] = await Promise.all([
      this.prisma.note.findMany({
        where: {
          evaluation: {
            classe: {
              niveau: { etablissementId: user.etablissementId },
              ...(filters.classeId ? { id: filters.classeId } : {}),
              ...(filters.anneeScolaire
                ? { anneeScolaire: filters.anneeScolaire }
                : {}),
            },
            ...(filters.matiereId
              ? { matiereId: filters.matiereId }
              : {}),
            ...(filters.periode ? { periode: filters.periode } : {}),
            ...(filters.numeroPeriode
              ? { numeroPeriode: filters.numeroPeriode }
              : {}),
          },
        },
        include: {
          evaluation: {
            include: {
              classe: { include: { niveau: { select: { nom: true } } } },
              matiere: true,
            },
          },
        },
      }),
      this.prisma.parametreNotation.findUnique({
        where: { etablissementId: user.etablissementId },
      }),
    ]) as [NoteReporting[], { seuilRattrapage: Prisma.Decimal | number | null } | null];

    const seuil = Number(parametre?.seuilRattrapage ?? 10);
    const elevesMoyennes = moyennesParElevePeriode(notes);
    const resume = buildRow(elevesMoyennes.map((m) => m.moyenne), seuil);

    // Par classe
    const classesMap = new Map<
      string,
      { nom: string; niveauNom: string; moyennes: number[]; eleves: Set<string> }
    >();
    notes.forEach((note) => {
      const classe = note.evaluation.classe;
      const current = classesMap.get(classe.id) ?? {
        nom: classe.nom,
        niveauNom: classe.niveau.nom,
        moyennes: [],
        eleves: new Set<string>(),
      };
      current.eleves.add(note.eleveId);
      classesMap.set(classe.id, current);
    });
    const parClasse = [...classesMap.entries()]
      .map(([classeId, c]) => {
        const moyennes = elevesMoyennes
          .filter((m) => m.classeId === classeId)
          .map((m) => m.moyenne);
        return {
          classeId,
          nom: c.nom,
          niveauNom: c.niveauNom,
          effectif: c.eleves.size,
          ...buildRow(moyennes, seuil),
        };
      })
      .sort((a, b) => a.niveauNom.localeCompare(b.niveauNom) || a.nom.localeCompare(b.nom));

    // Par matière : moyenne des notes pondérées + taux de réussite par (élève, période)
    const matieresMap = new Map<
      string,
      { nom: string; coefficient: number; items: NoteEvaluation[]; parEleve: Map<string, NoteEvaluation[]> }
    >();
    notes.forEach((note) => {
      const matiere = note.evaluation.matiere;
      const current = matieresMap.get(matiere.id) ?? {
        nom: matiere.nom,
        coefficient: Number(matiere.coefficient),
        items: [],
        parEleve: new Map<string, NoteEvaluation[]>(),
      };
      current.items.push(note);
      const key = `${note.eleveId}|${note.evaluation.periode}|${note.evaluation.numeroPeriode}`;
      const eleveItems = current.parEleve.get(key) ?? [];
      eleveItems.push(note);
      current.parEleve.set(key, eleveItems);
      matieresMap.set(matiere.id, current);
    });
    const parMatiere = [...matieresMap.entries()]
      .map(([matiereId, m]) => {
        const moyennesEleves = [...m.parEleve.values()].map((items) =>
          calculerMoyenneMatiere(items),
        );
        return {
          matiereId,
          nom: m.nom,
          coefficient: m.coefficient,
          moyenne: calculerMoyenneMatiere(m.items),
          tauxReussite: calculerTauxReussite(moyennesEleves, seuil),
          totalNotes: m.items.length,
        };
      })
      .sort((a, b) => a.nom.localeCompare(b.nom));

    // Par période
    const periodesMap = new Map<string, MoyenneElevePeriode[]>();
    elevesMoyennes.forEach((m) => {
      const key = `${m.periode}|${m.numeroPeriode}`;
      const list = periodesMap.get(key) ?? [];
      list.push(m);
      periodesMap.set(key, list);
    });
    const parPeriode = [...periodesMap.entries()]
      .map(([key, list]) => {
        const [periode, numero] = key.split('|');
        return {
          periode: periode as Periode,
          numeroPeriode: Number(numero),
          ...buildRow(list.map((m) => m.moyenne), seuil),
        };
      })
      .sort((a, b) => a.numeroPeriode - b.numeroPeriode || a.periode.localeCompare(b.periode));

    return {
      seuilRattrapage: seuil,
      filtres: filters,
      resume: {
        moyenneGenerale: resume.moyenne,
        tauxReussite: resume.tauxReussite,
        totalEleves: new Set(elevesMoyennes.map((m) => m.eleveId)).size,
        totalNotes: notes.length,
        totalEvaluations: new Set(
          notes.map((n) => (n.evaluation as any).id).filter(Boolean),
        ).size,
      },
      parClasse,
      parMatiere,
      parPeriode,
    };
  }
}
