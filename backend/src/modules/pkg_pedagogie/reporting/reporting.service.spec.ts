import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import {
  calculerTauxReussite,
  moyennesParElevePeriode,
  NoteReporting,
  ReportingService,
} from './reporting.service';

const ETAB = 'etab-1';
const directeur: JwtPayload = {
  sub: 'dir-1',
  email: 'dir@example.com',
  role: 'DIRECTEUR',
  etablissementId: ETAB,
};
const professeur: JwtPayload = {
  ...directeur,
  sub: 'prof-1',
  role: 'PROFESSEUR',
};

const note = (
  eleveId: string,
  valeur: number,
  matiereId: string,
  matiereNom: string,
  coefMatiere: number,
  coefEval = 1,
  classeId = 'classe-1',
): NoteReporting => ({
  eleveId,
  valeur,
  evaluation: {
    id: `eval-${eleveId}-${matiereId}-${valeur}`,
    periode: 'TRIMESTRE',
    numeroPeriode: 1,
    classeId,
    coefficient: coefEval,
    classe: {
      id: classeId,
      nom: classeId === 'classe-1' ? 'Terminale A' : 'Terminale B',
      niveau: { nom: 'Terminale' },
    },
    matiereId,
    matiere: { id: matiereId, nom: matiereNom, coefficient: coefMatiere },
  },
});

const notes = [
  note('eleve-1', 15, 'math', 'Mathématiques', 4, 1),
  note('eleve-1', 16, 'math', 'Mathématiques', 4, 3),
  note('eleve-1', 12, 'fr', 'Français', 2),
  note('eleve-2', 8, 'math', 'Mathématiques', 4),
  note('eleve-2', 14, 'fr', 'Français', 2),
];

describe('reporting pédagogique', () => {
  let service: ReportingService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      note: { findMany: jest.fn().mockResolvedValue(notes) },
      parametreNotation: {
        findUnique: jest.fn().mockResolvedValue({ seuilRattrapage: 10 }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportingService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ReportingService>(ReportingService);
  });

  it('calcule un taux de réussite arrondi au dixième', () => {
    expect(calculerTauxReussite([8, 10, 14, 16], 10)).toBe(75);
    expect(calculerTauxReussite([], 10)).toBe(0);
  });

  it('calcule la moyenne générale d’un élève comme dans les bulletins', () => {
    const result = moyennesParElevePeriode(notes);
    const alice = result.find((m) => m.eleveId === 'eleve-1');
    const bob = result.find((m) => m.eleveId === 'eleve-2');
    // Alice : maths (15*1+16*3)/4 = 15.75, français 12 -> (15.75*4 + 12*2)/6 = 14.5
    // Bob : (8*4 + 14*2)/6 = 10
    expect(alice?.moyenne).toBe(14.5);
    expect(bob?.moyenne).toBe(10);
  });

  it('agrège les moyennes et taux par classe, matière et période', async () => {
    const report = await service.getReport(directeur, {});

    expect(report.resume.moyenneGenerale).toBe(12.25);
    expect(report.resume.tauxReussite).toBe(100);
    expect(report.resume.totalEleves).toBe(2);
    expect(report.resume.totalNotes).toBe(5);
    expect(report.resume.totalEvaluations).toBe(5);
    expect(report.parClasse[0]).toEqual(
      expect.objectContaining({
        nom: 'Terminale A',
        niveauNom: 'Terminale',
        effectif: 2,
        moyenne: 12.25,
        tauxReussite: 100,
      }),
    );
    expect(report.parMatiere).toHaveLength(2);
    expect(report.parMatiere.find((m) => m.nom === 'Français')?.moyenne).toBe(13);
    expect(report.parPeriode[0]).toEqual(
      expect.objectContaining({ periode: 'TRIMESTRE', numeroPeriode: 1 }),
    );
  });

  it('applique les filtres et le périmètre établissement du token', async () => {
    await service.getReport(directeur, {
      classeId: 'classe-1',
      periode: 'TRIMESTRE',
      numeroPeriode: 1,
      anneeScolaire: '2026-2027',
    });

    expect(prisma.note.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          evaluation: expect.objectContaining({
            classe: expect.objectContaining({
              niveau: { etablissementId: ETAB },
              id: 'classe-1',
              anneeScolaire: '2026-2027',
            }),
            periode: 'TRIMESTRE',
            numeroPeriode: 1,
          }),
        }),
      }),
    );
  });

  it('utilise le seuilRattrapage configuré pour le taux de réussite', async () => {
    prisma.parametreNotation.findUnique.mockResolvedValue({
      seuilRattrapage: 15,
    });

    const report = await service.getReport(directeur, {});
    expect(report.resume.tauxReussite).toBe(0);
  });

  it('réserve le reporting au directeur', async () => {
    await expect(service.getReport(professeur, {})).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.note.findMany).not.toHaveBeenCalled();
  });
});
