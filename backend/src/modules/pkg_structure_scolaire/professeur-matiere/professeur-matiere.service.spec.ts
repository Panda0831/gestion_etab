import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { ProfesseurMatiereService } from './professeur-matiere.service';

const ETAB = 'etab-1';
const dto = { professeurId: 'prof-1', matiereId: 'mat-1' };
const fakeProf = { id: 'prof-1', nom: 'Rakoto', prenom: 'Jean', email: 'j@ecole.mg' };
const fakeMatiere = { id: 'mat-1', nom: 'Mathématiques', etablissementId: ETAB };

describe('ProfesseurMatiereService', () => {
  let service: ProfesseurMatiereService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      utilisateur: { findFirst: jest.fn().mockResolvedValue(fakeProf) },
      matiere: { findFirst: jest.fn().mockResolvedValue(fakeMatiere) },
      professeurMatiere: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'aff-1', ...data, professeur: fakeProf, matiere: fakeMatiere }),
        ),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfesseurMatiereService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ProfesseurMatiereService>(ProfesseurMatiereService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('crée une affectation entre un professeur et une matière du même établissement', async () => {
    const result = await service.create(dto, ETAB);
    expect(result.id).toBe('aff-1');
    expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith({
      where: { id: 'prof-1', etablissementId: ETAB, role: 'PROFESSEUR' },
    });
    expect(prisma.matiere.findFirst).toHaveBeenCalledWith({
      where: { id: 'mat-1', etablissementId: ETAB },
    });
  });

  it('rejette un utilisateur qui n’est pas professeur', async () => {
    prisma.utilisateur.findFirst.mockResolvedValue(null);
    await expect(service.create(dto, ETAB)).rejects.toThrow(BadRequestException);
    expect(prisma.professeurMatiere.create).not.toHaveBeenCalled();
  });

  it('rejette un doublon d’affectation', async () => {
    prisma.professeurMatiere.findFirst.mockResolvedValue({ id: 'aff-0', ...dto });
    await expect(service.create(dto, ETAB)).rejects.toThrow(ConflictException);
  });

  it('filtre les affectations par établissement et professeur', async () => {
    await service.findAll(ETAB, { professeurId: 'prof-1' });
    expect(prisma.professeurMatiere.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { matiere: { etablissementId: ETAB }, professeurId: 'prof-1' },
      }),
    );
  });
});
