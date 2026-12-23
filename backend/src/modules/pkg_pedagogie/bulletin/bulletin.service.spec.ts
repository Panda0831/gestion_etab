import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import {
  BulletinService,
  calculerMoyenneGenerale,
  calculerMoyenneMatiere,
  determinerMention,
} from './bulletin.service';
import { GenererBulletinsDto } from './dto/generer-bulletins.dto';

const ETAB = 'etab-1';
const directeur: JwtPayload = {
  sub: 'dir-1',
  email: 'dir@example.com',
  role: 'DIRECTEUR',
  etablissementId: ETAB,
};
const parent: JwtPayload = {
  ...directeur,
  sub: 'parent-1',
  role: 'PARENT',
};

const dto: GenererBulletinsDto = {
  classeId: 'classe-1',
  periode: 'TRIMESTRE',
  numeroPeriode: 1,
  anneeScolaire: '2026-2027',
};

const note = (valeur: number, matiereId: string, coefEval = 1, coefMat = 1) => ({
  id: `note-${valeur}-${matiereId}`,
  valeur,
  evaluation: {
    matiereId,
    coefficient: coefEval,
    matiere: { id: matiereId, nom: matiereId, coefficient: coefMat },
  },
});

describe('calculs de moyennes', () => {
  it('pondère les notes d’une matière par le coefficient des évaluations', () => {
    expect(
      calculerMoyenneMatiere([
        note(10, 'math', 1),
        note(16, 'math', 3),
      ]),
    ).toBe(14.5);
  });

  it('pondère les matières par leur coefficient pour la moyenne générale', () => {
    expect(
      calculerMoyenneGenerale([
        { moyenne: 14, coefficient: 4 },
        { moyenne: 10, coefficient: 1 },
      ]),
    ).toBe(13.2);
  });

  it('détermine la mention à partir du seuil de rattrapage', () => {
    expect(determinerMention(17, 10)).toBe('Très bien');
    expect(determinerMention(15, 10)).toBe('Bien');
    expect(determinerMention(12.5, 10)).toBe('Assez bien');
    expect(determinerMention(10, 10)).toBe('Passable');
    expect(determinerMention(9.5, 10)).toBe('Rattrapage');
    expect(determinerMention(9.5, 8)).toBe('Passable');
  });
});

describe('BulletinService', () => {
  let service: BulletinService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      classe: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'classe-1',
          niveau: { etablissementId: ETAB },
        }),
      },
      eleve: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'eleve-1', utilisateur: { nom: 'A', prenom: 'Alice' } },
          { id: 'eleve-2', utilisateur: { nom: 'B', prenom: 'Bob' } },
        ]),
      },
      evaluation: { findMany: jest.fn().mockResolvedValue([]) },
      parametreNotation: {
        findUnique: jest.fn().mockResolvedValue({ seuilRattrapage: 10 }),
      },
      bulletin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'bulletin-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest
          .fn()
          .mockImplementation(({ create }) =>
            Promise.resolve({ id: `bulletin-${create.eleveId}`, ...create }),
          ),
        update: jest.fn().mockResolvedValue({ id: 'bulletin-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'bulletin-1' }),
      },
      bulletinDetail: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      etablissement: {
        findUnique: jest.fn().mockResolvedValue({ nom: 'École Les Iris' }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [BulletinService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<BulletinService>(BulletinService);
  });

  it('génère un bulletin par élève inscrit avec moyenne, rang et mention', async () => {
    prisma.evaluation.findMany.mockResolvedValue([
      {
        id: 'eval-1',
        matiereId: 'math',
        coefficient: 1,
        matiere: { id: 'math', nom: 'Mathématiques', coefficient: 4 },
        notes: [
          { id: 'n1', eleveId: 'eleve-1', valeur: 15, appreciation: null },
          { id: 'n2', eleveId: 'eleve-2', valeur: 8, appreciation: null },
        ],
      },
      {
        id: 'eval-2',
        matiereId: 'fr',
        coefficient: 1,
        matiere: { id: 'fr', nom: 'Français', coefficient: 2 },
        notes: [
          { id: 'n3', eleveId: 'eleve-1', valeur: 12, appreciation: null },
          { id: 'n4', eleveId: 'eleve-2', valeur: 14, appreciation: null },
        ],
      },
    ]);

    const result = await service.generate(dto, directeur);

    expect(result.count).toBe(2);
    const b1 = result.bulletins.find((b: any) => b.eleveId === 'eleve-1');
    const b2 = result.bulletins.find((b: any) => b.eleveId === 'eleve-2');
    // Alice : (15*4 + 12*2)/6 = 14 ; Bob : (8*4 + 14*2)/6 = 10
    expect(Number(b1.moyenneGenerale)).toBe(14);
    expect(b1.rang).toBe(1);
    expect(b1.mention).toBe('Bien');
    expect(Number(b2.moyenneGenerale)).toBe(10);
    expect(b2.rang).toBe(2);
    expect(b2.mention).toBe('Passable');
    expect(prisma.bulletinDetail.createMany).toHaveBeenCalledTimes(2);
  });

  it('rejette une classe d’un autre établissement', async () => {
    prisma.classe.findUnique.mockResolvedValue({
      id: 'classe-1',
      niveau: { etablissementId: 'etab-2' },
    });

    await expect(service.generate(dto, directeur)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('interdit la génération à un parent', async () => {
    await expect(service.generate(dto, parent)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('scope la consultation des bulletins au parent connecté', async () => {
    await service.findAll(parent);
    expect(prisma.bulletin.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          eleve: expect.objectContaining({
            parent: { utilisateurId: 'parent-1' },
          }),
        }),
      }),
    );
  });

  it('charge le nom de l’établissement pour le PDF', async () => {
    const data = await service.getPdfData('bulletin-1', directeur);
    expect(data.etablissementNom).toBe('École Les Iris');
    expect(data.bulletin).toEqual({ id: 'bulletin-1' });
  });
});
