import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateEvaluationDto } from './dto/create-evaluation.dto';
import { EvaluationService } from './evaluation.service';

const ETAB = 'etab-1';
const profUser: JwtPayload = {
  sub: 'prof-1',
  email: 'prof@example.com',
  role: 'PROFESSEUR',
  etablissementId: ETAB,
};
const directeurUser: JwtPayload = {
  ...profUser,
  sub: 'dir-1',
  role: 'DIRECTEUR',
};

const createDto: CreateEvaluationDto = {
  matiereId: 'matiere-1',
  classeId: 'classe-1',
  titre: 'Contrôle 1',
  type: 'CONTROLE',
  coefficient: 2,
  periode: 'TRIMESTRE',
  numeroPeriode: 1,
  dateEvaluation: '2026-10-15',
};

describe('EvaluationService', () => {
  let service: EvaluationService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      classe: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'classe-1',
          niveau: { etablissementId: ETAB },
        }),
      },
      matiere: {
        findFirst: jest.fn().mockResolvedValue({ id: 'matiere-1' }),
      },
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prof-1', role: 'PROFESSEUR' }),
      },
      evaluation: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({ id: 'eval-1', professeurId: 'prof-1' }),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'eval-1', ...data }),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'eval-1', ...data }),
        ),
        delete: jest.fn().mockResolvedValue({ id: 'eval-1' }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EvaluationService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<EvaluationService>(EvaluationService);
  });

  it('crée une évaluation en forçant le professeur connecté', async () => {
    const result = await service.create(
      { ...createDto, professeurId: 'autre-prof' },
      profUser,
    );

    const data = prisma.evaluation.create.mock.calls[0][0].data;
    expect(data.professeurId).toBe('prof-1');
    expect(data.dateEvaluation).toBeInstanceOf(Date);
    expect(result.titre).toBe('Contrôle 1');
  });

  it('applique le coefficient par défaut à 1', async () => {
    await service.create({ ...createDto, coefficient: undefined }, profUser);
    expect(prisma.evaluation.create.mock.calls[0][0].data.coefficient).toBe(1);
  });

  it('rejette une classe appartenant à un autre établissement', async () => {
    prisma.classe.findUnique.mockResolvedValue({
      id: 'classe-1',
      niveau: { etablissementId: 'etab-2' },
    });

    await expect(service.create(createDto, profUser)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.evaluation.create).not.toHaveBeenCalled();
  });

  it('rejette une matière appartenant à un autre établissement', async () => {
    prisma.matiere.findFirst.mockResolvedValue(null);

    await expect(service.create(createDto, profUser)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('permet au directeur de choisir le professeur de l’évaluation', async () => {
    await service.create(
      { ...createDto, professeurId: 'prof-1' },
      directeurUser,
    );
    expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 'prof-1' }) }),
    );
    expect(prisma.evaluation.create.mock.calls[0][0].data.professeurId).toBe(
      'prof-1',
    );
  });

  it('filtre les évaluations par établissement et par professeur', async () => {
    await service.findAll(profUser, { classeId: 'classe-1' });
    expect(prisma.evaluation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          professeurId: 'prof-1',
          classeId: 'classe-1',
          classe: { niveau: { etablissementId: ETAB } },
        }),
      }),
    );
  });

  it('scope les évaluations à la classe de l’élève connecté', async () => {
    await service.findAll({ ...profUser, sub: 'eleve-1', role: 'ELEVE' });
    expect(prisma.evaluation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          classe: expect.objectContaining({
            niveau: { etablissementId: ETAB },
            eleves: { some: { utilisateurId: 'eleve-1' } },
          }),
        }),
      }),
    );
  });

  it('scope les évaluations aux enfants du parent connecté', async () => {
    await service.findAll({ ...profUser, sub: 'parent-1', role: 'PARENT' });
    expect(prisma.evaluation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          classe: expect.objectContaining({
            eleves: { some: { parent: { utilisateurId: 'parent-1' } } },
          }),
        }),
      }),
    );
  });

  it('interdit à un professeur de réattribuer une évaluation', async () => {
    await expect(
      service.update('eval-1', { professeurId: 'prof-2' }, profUser),
    ).rejects.toThrow(ForbiddenException);
  });

  it('scope la suppression à l’établissement', async () => {
    await service.remove('eval-1', profUser);
    expect(prisma.evaluation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'eval-1',
          classe: { niveau: { etablissementId: ETAB } },
        }),
      }),
    );
    expect(prisma.evaluation.delete).toHaveBeenCalledWith({
      where: { id: 'eval-1' },
    });
  });
});
