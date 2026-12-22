import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateEmploiDuTempDto } from './dto/create-emploi-du-temp.dto';
import { EmploiDuTempsService } from './emploi-du-temps.service';

const ETAB = 'etab-1';

const createDto: CreateEmploiDuTempDto = {
  classeId: 'classe-1',
  matiereId: 'matiere-1',
  professeurId: 'prof-1',
  jour: 'LUNDI',
  heureDebut: '08:00',
  heureFin: '10:00',
  salle: 'Salle 12',
};

const fakeClasse = { id: 'classe-1', nom: 'Terminale A', niveau: { nom: 'Terminale' } };
const fakeMatiere = { id: 'matiere-1', nom: 'Mathématiques' };
const fakeProf = { id: 'prof-1', nom: 'Rakoto', prenom: 'Jean' };

describe('EmploiDuTempsService', () => {
  let service: EmploiDuTempsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      classe: { findFirst: jest.fn().mockResolvedValue(fakeClasse) },
      matiere: { findFirst: jest.fn().mockResolvedValue(fakeMatiere) },
      utilisateur: { findFirst: jest.fn().mockResolvedValue(fakeProf) },
      emploiDuTemps: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'creneau-1',
            ...data,
            classe: fakeClasse,
            matiere: fakeMatiere,
            professeur: fakeProf,
          }),
        ),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmploiDuTempsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<EmploiDuTempsService>(EmploiDuTempsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('convertit les heures HH:mm en Date pour Prisma et les restitue en HH:mm', async () => {
    const result = await service.create(createDto, ETAB);

    const createdData = prisma.emploiDuTemps.create.mock.calls[0][0].data;
    expect(createdData.etablissementId).toBe(ETAB);
    expect(createdData.heureDebut.toISOString()).toBe('1970-01-01T08:00:00.000Z');
    expect(createdData.heureFin.toISOString()).toBe('1970-01-01T10:00:00.000Z');
    expect(result.heureDebut).toBe('08:00');
    expect(result.heureFin).toBe('10:00');
    expect(result.salle).toBe('Salle 12');
  });

  it('rejette un créneau dont la fin précède ou égale le début', async () => {
    await expect(
      service.create({ ...createDto, heureDebut: '10:00', heureFin: '09:00' }, ETAB),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.create({ ...createDto, heureDebut: '10:00', heureFin: '10:00' }, ETAB),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.emploiDuTemps.create).not.toHaveBeenCalled();
  });

  it('détecte un chevauchement pour la même classe', async () => {
    prisma.emploiDuTemps.findMany.mockResolvedValue([
      {
        id: 'autre',
        classeId: 'classe-1',
        professeurId: 'prof-2',
        salle: 'Salle 9',
        heureDebut: new Date('1970-01-01T09:30:00.000Z'),
        heureFin: new Date('1970-01-01T11:00:00.000Z'),
        classe: fakeClasse,
        matiere: fakeMatiere,
      },
    ]);

    await expect(service.create(createDto, ETAB)).rejects.toThrow(
      ConflictException,
    );
    const where = prisma.emploiDuTemps.findMany.mock.calls[0][0].where;
    expect(where.heureDebut.lt.toISOString()).toBe('1970-01-01T10:00:00.000Z');
    expect(where.heureFin.gt.toISOString()).toBe('1970-01-01T08:00:00.000Z');
    expect(where.OR).toEqual(
      expect.arrayContaining([{ classeId: 'classe-1' }, { professeurId: 'prof-1' }, { salle: { equals: 'Salle 12', mode: 'insensitive' } }]),
    );
    expect(prisma.emploiDuTemps.create).not.toHaveBeenCalled();
  });

  it('détecte un chevauchement pour le même professeur sur une autre classe', async () => {
    prisma.emploiDuTemps.findMany.mockResolvedValue([
      {
        id: 'autre',
        classeId: 'classe-2',
        professeurId: 'prof-1',
        salle: 'Salle 9',
        heureDebut: new Date('1970-01-01T09:00:00.000Z'),
        heureFin: new Date('1970-01-01T10:30:00.000Z'),
        classe: { nom: 'Première B' },
        matiere: fakeMatiere,
      },
    ]);

    await expect(service.create(createDto, ETAB)).rejects.toThrow(
      /ce professeur/,
    );
  });

  it('n’applique pas de conflit salle quand aucune salle n’est renseignée', async () => {
    const dto = { ...createDto, professeurId: undefined, salle: undefined };

    await service.create(dto, ETAB);

    const where = prisma.emploiDuTemps.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([{ classeId: 'classe-1' }]);
  });

  it('filtre les créneaux par établissement, classe et jour', async () => {
    prisma.emploiDuTemps.findMany.mockResolvedValue([]);

    await service.findAll(ETAB, { classeId: 'classe-1', jour: 'MARDI' });

    expect(prisma.emploiDuTemps.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { etablissementId: ETAB, classeId: 'classe-1', jour: 'MARDI' },
      }),
    );
  });

  it('rejette un jour invalide', async () => {
    await expect(
      service.findAll(ETAB, { jour: 'DIMANCHE' as any }),
    ).rejects.toThrow(BadRequestException);
  });
});
