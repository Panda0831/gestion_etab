import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';
import { DiscussionService } from './discussion.service';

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
const eleve: JwtPayload = {
  ...directeur,
  sub: 'eleve-1',
  role: 'ELEVE',
};

const makePrisma = () => ({
  discussion: {
    create: jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({ id: 'disc-1', ...data }),
    ),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue({ id: 'disc-1' }),
    update: jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({ id: 'disc-1', ...data }),
    ),
    delete: jest.fn().mockResolvedValue({ id: 'disc-1' }),
  },
  classe: { findFirst: jest.fn().mockResolvedValue({ id: 'classe-1' }) },
  eleve: {
    findMany: jest.fn().mockResolvedValue([
      {
        utilisateurId: 'eleve-1',
        parent: { utilisateurId: 'parent-1' },
      },
    ]),
  },
  clubEvenement: {
    findFirst: jest.fn().mockResolvedValue({
      id: 'club-1',
      membres: [{ utilisateurId: 'eleve-1' }],
      organisateurs: [{ utilisateurId: 'prof-1' }],
    }),
  },
  utilisateur: {
    findMany: jest.fn().mockImplementation(({ where }) =>
      Promise.resolve(where.id.in.map((id: string) => ({ id }))),
    ),
  },
});

describe('DiscussionService', () => {
  let service: DiscussionService;
  let prisma: ReturnType<typeof makePrisma>;
  let gateway: Record<string, jest.Mock>;

  beforeEach(async () => {
    prisma = makePrisma();
    gateway = {
      emitDiscussionCreated: jest.fn(),
      emitDiscussionUpdated: jest.fn(),
      emitDiscussionDeleted: jest.fn(),
      emitMembersChanged: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DiscussionService,
        { provide: PrismaService, useValue: prisma },
        { provide: MessagerieGateway, useValue: gateway },
      ],
    }).compile();

    service = module.get<DiscussionService>(DiscussionService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('scope les discussions à l’établissement et aux GENERAL ou membres', () => {
    expect(service.scopeWhere(eleve)).toEqual({
      etablissementId: ETAB,
      OR: [
        { type: 'GENERAL' },
        { membres: { some: { utilisateurId: 'eleve-1' } } },
      ],
    });
  });

  it('crée une discussion CLASSE avec les élèves inscrits, leurs parents et l’auteur', async () => {
    const result = await service.create(
      { nom: 'Terminale A', type: 'CLASSE', referenceId: 'classe-1' },
      professeur,
    );

    expect(result.etablissementId).toBe(ETAB);
    expect(prisma.discussion.create.mock.calls[0][0].data.membres.create).toEqual(
      [
        { utilisateurId: 'prof-1' },
        { utilisateurId: 'eleve-1' },
        { utilisateurId: 'parent-1' },
      ],
    );
  });

  it('crée une discussion CLUB à partir des membres et organisateurs du club', async () => {
    prisma.discussion.findFirst.mockResolvedValue(null);
    await service.create(
      { nom: 'Club robotique', type: 'CLUB', referenceId: 'club-1' },
      professeur,
    );

    expect(prisma.clubEvenement.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'club-1',
          etablissementId: ETAB,
          type: 'CLUB',
        }),
      }),
    );
    expect(prisma.discussion.create.mock.calls[0][0].data.membres.create).toEqual(
      [
        { utilisateurId: 'prof-1' },
        { utilisateurId: 'eleve-1' },
      ],
    );
  });

  it('refuse de créer un doublon de discussion pour un club ou un événement', async () => {
    await expect(
      service.create(
        { nom: 'Club robotique', type: 'CLUB', referenceId: 'club-1' },
        professeur,
      ),
    ).rejects.toThrow(ConflictException);
    expect(prisma.discussion.create).not.toHaveBeenCalled();
  });

  it('exige une référence pour une discussion de type CLASSE', async () => {
    await expect(
      service.create({ nom: 'Sans classe', type: 'CLASSE' }, professeur),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse une référence sur une discussion GENERAL', async () => {
    await expect(
      service.create(
        { nom: 'Général', type: 'GENERAL', referenceId: 'classe-1' },
        professeur,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('interdit la création à un élève', async () => {
    await expect(
      service.create({ nom: 'Test', type: 'GENERAL' }, eleve),
    ).rejects.toThrow(ForbiddenException);
  });

  it('jette NotFound si la discussion est hors périmètre', async () => {
    prisma.discussion.findFirst.mockResolvedValue(null);
    await expect(service.findOne('disc-1', eleve)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('réserve la suppression à la direction et au secrétariat', async () => {
    await expect(service.remove('disc-1', professeur)).rejects.toThrow(
      ForbiddenException,
    );
    await service.remove('disc-1', directeur);
    expect(prisma.discussion.delete).toHaveBeenCalledWith({
      where: { id: 'disc-1' },
    });
  });
});
