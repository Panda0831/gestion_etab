import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { BulkNotesDto } from './dto/bulk-notes.dto';
import { CreateNoteDto } from './dto/create-note.dto';
import { NoteService } from './note.service';

const ETAB = 'etab-1';
const profUser: JwtPayload = {
  sub: 'prof-1',
  email: 'prof@example.com',
  role: 'PROFESSEUR',
  etablissementId: ETAB,
};
const secretaireUser: JwtPayload = {
  ...profUser,
  sub: 'sec-1',
  role: 'SECRETAIRE',
};

const createDto: CreateNoteDto = {
  evaluationId: 'eval-1',
  eleveId: 'eleve-1',
  valeur: 15.5,
  appreciation: 'Bon travail',
};

const fakeEvaluation = {
  id: 'eval-1',
  classeId: 'classe-1',
  professeurId: 'prof-1',
  classe: { id: 'classe-1', nom: 'Terminale A' },
};

describe('NoteService', () => {
  let service: NoteService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      evaluation: {
        findFirst: jest.fn().mockResolvedValue(fakeEvaluation),
      },
      eleve: {
        findMany: jest.fn().mockResolvedValue([{ id: 'eleve-1' }]),
      },
      note: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({
          id: 'note-1',
          evaluationId: 'eval-1',
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'note-1', ...data }),
        ),
        upsert: jest.fn().mockImplementation(({ create }) =>
          Promise.resolve({ id: 'note-1', ...create }),
        ),
        update: jest.fn().mockResolvedValue({ id: 'note-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'note-1' }),
      },
      $transaction: jest.fn().mockImplementation((ops: Promise<any>[]) =>
        Promise.all(ops),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [NoteService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<NoteService>(NoteService);
  });

  it('saisit une note en enregistrant l’auteur', async () => {
    const result = await service.create(createDto, profUser);

    expect(prisma.note.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        evaluationId: 'eval-1',
        eleveId: 'eleve-1',
        valeur: 15.5,
        appreciation: 'Bon travail',
        saisiePar: 'prof-1',
      }),
    );
    expect(result.valeur).toBe(15.5);
  });

  it('rejette une note si l’évaluation est dans un autre établissement', async () => {
    prisma.evaluation.findFirst.mockResolvedValue(null);

    await expect(service.create(createDto, profUser)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.note.create).not.toHaveBeenCalled();
  });

  it('interdit à un professeur de saisir sur une évaluation d’un collègue', async () => {
    prisma.evaluation.findFirst.mockResolvedValue({
      ...fakeEvaluation,
      professeurId: 'prof-2',
    });

    await expect(service.create(createDto, profUser)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejette un élève qui n’est pas dans la classe de l’évaluation', async () => {
    prisma.eleve.findMany.mockResolvedValue([]);

    await expect(service.create(createDto, profUser)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejette une note déjà existante en création simple', async () => {
    prisma.note.findUnique.mockResolvedValue({ id: 'note-1' });

    await expect(service.create(createDto, profUser)).rejects.toThrow(
      ConflictException,
    );
  });

  it('interdit la saisie au rôle secrétaire', async () => {
    await expect(service.create(createDto, secretaireUser)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('enregistre un lot de notes par upsert', async () => {
    const dto: BulkNotesDto = {
      evaluationId: 'eval-1',
      notes: [
        { eleveId: 'eleve-1', valeur: 14, appreciation: 'Bien' },
        { eleveId: 'eleve-2', valeur: 18 },
      ],
    };
    prisma.eleve.findMany.mockResolvedValue([
      { id: 'eleve-1' },
      { id: 'eleve-2' },
    ]);

    const result = await service.bulk(dto, profUser);

    expect(result.count).toBe(2);
    expect(prisma.note.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.note.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          evaluationId_eleveId: {
            evaluationId: 'eval-1',
            eleveId: 'eleve-2',
          },
        },
        update: expect.objectContaining({
          valeur: 18,
          appreciation: null,
          saisiePar: 'prof-1',
        }),
      }),
    );
  });

  it('rejette un lot contenant deux fois le même élève', async () => {
    const dto: BulkNotesDto = {
      evaluationId: 'eval-1',
      notes: [
        { eleveId: 'eleve-1', valeur: 14 },
        { eleveId: 'eleve-1', valeur: 16 },
      ],
    };

    await expect(service.bulk(dto, profUser)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('scope les notes à l’élève connecté', async () => {
    await service.findAll({ ...profUser, sub: 'eleve-1', role: 'ELEVE' });
    expect(prisma.note.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          eleve: { utilisateurId: 'eleve-1' },
          evaluation: expect.objectContaining({
            classe: { niveau: { etablissementId: ETAB } },
          }),
        }),
      }),
    );
  });

  it('scope les notes aux enfants du parent connecté', async () => {
    await service.findAll({ ...profUser, sub: 'parent-1', role: 'PARENT' });
    expect(prisma.note.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          eleve: { parent: { utilisateurId: 'parent-1' } },
        }),
      }),
    );
  });

  it('scope la liste des notes à l’établissement', async () => {
    await service.findAll(profUser, { evaluationId: 'eval-1' });
    expect(prisma.note.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          evaluationId: 'eval-1',
          evaluation: expect.objectContaining({
            professeurId: 'prof-1',
            classe: { niveau: { etablissementId: ETAB } },
          }),
        }),
      }),
    );
  });
});
