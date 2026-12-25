import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionService } from '../discussion/discussion.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';
import { DiscussionMembreService } from './discussion-membre.service';

const ETAB = 'etab-1';
const eleve: JwtPayload = {
  sub: 'eleve-1',
  email: 'eleve@example.com',
  role: 'ELEVE',
  etablissementId: ETAB,
};
const professeur: JwtPayload = { ...eleve, sub: 'prof-1', role: 'PROFESSEUR' };

describe('DiscussionMembreService', () => {
  let service: DiscussionMembreService;
  let prisma: any;
  let discussionService: { assertAccessible: jest.Mock };
  let gateway: { emitMembersChanged: jest.Mock };

  beforeEach(async () => {
    gateway = { emitMembersChanged: jest.fn() };
    prisma = {
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({ id: 'eleve-2' }),
      },
      discussionMembre: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({ id: 'dm-1' }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    discussionService = {
      assertAccessible: jest.fn().mockResolvedValue({ id: 'disc-1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DiscussionMembreService,
        { provide: PrismaService, useValue: prisma },
        { provide: DiscussionService, useValue: discussionService },
        { provide: MessagerieGateway, useValue: gateway },
      ],
    }).compile();

    service = module.get<DiscussionMembreService>(DiscussionMembreService);
  });

  it('refuse l’ajout d’un membre par un élève', async () => {
    await expect(service.add('disc-1', 'eleve-2', eleve)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('refuse un membre d’un autre établissement', async () => {
    prisma.utilisateur.findFirst.mockResolvedValue(null);
    await expect(service.add('disc-1', 'eleve-2', professeur)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('ajoute un membre de l’établissement', async () => {
    await service.add('disc-1', 'eleve-2', professeur);
    expect(prisma.discussionMembre.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          discussionId_utilisateurId: {
            discussionId: 'disc-1',
            utilisateurId: 'eleve-2',
          },
        },
        create: { discussionId: 'disc-1', utilisateurId: 'eleve-2' },
      }),
    );
  });

  it('permet à un élève de quitter uniquement sa propre adhésion', async () => {
    await service.remove('disc-1', 'eleve-1', eleve);
    expect(prisma.discussionMembre.deleteMany).toHaveBeenCalledWith({
      where: { discussionId: 'disc-1', utilisateurId: 'eleve-1' },
    });
    await expect(service.remove('disc-1', 'eleve-2', eleve)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
