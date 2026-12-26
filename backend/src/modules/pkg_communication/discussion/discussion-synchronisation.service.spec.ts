import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';
import { DiscussionSynchronisationService } from './discussion-synchronisation.service';

const ETAB = 'etab-1';
const discussion = {
  id: 'disc-1',
  etablissementId: ETAB,
  nom: 'Club robotique',
  type: 'CLUB',
};

describe('DiscussionSynchronisationService', () => {
  let service: DiscussionSynchronisationService;
  let prisma: any;
  let gateway: Record<string, jest.Mock>;

  beforeEach(async () => {
    prisma = {
      discussion: {
        create: jest.fn().mockResolvedValue(discussion),
        findFirst: jest.fn().mockResolvedValue(discussion),
        findMany: jest.fn().mockResolvedValue([discussion]),
        update: jest.fn().mockResolvedValue(discussion),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      discussionMembre: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      clubEvenement: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'club-1',
          type: 'CLUB',
          responsableId: 'prof-1',
          membres: [{ utilisateurId: 'eleve-1' }],
          organisateurs: [],
        }),
      },
    };
    gateway = {
      emitDiscussionCreated: jest.fn(),
      emitDiscussionUpdated: jest.fn(),
      emitDiscussionDeleted: jest.fn(),
      emitMembersChanged: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DiscussionSynchronisationService,
        { provide: PrismaService, useValue: prisma },
        { provide: MessagerieGateway, useValue: gateway },
      ],
    }).compile();

    service = module.get<DiscussionSynchronisationService>(
      DiscussionSynchronisationService,
    );
  });

  it('crée une discussion CLUB rattachée avec les membres dédupliqués', async () => {
    const tx = { discussion: { create: jest.fn().mockResolvedValue(discussion) } };
    const created = await service.creerPourClubEvenement({
      tx: tx as any,
      clubEvenementId: 'club-1',
      etablissementId: ETAB,
      nom: 'Club robotique',
      type: 'CLUB' as any,
      utilisateurIds: ['prof-1', 'eleve-1', 'prof-1'],
    });

    expect(tx.discussion.create).toHaveBeenCalledWith({
      data: {
        etablissementId: ETAB,
        nom: 'Club robotique',
        type: 'CLUB',
        referenceId: 'club-1',
        membres: {
          create: [{ utilisateurId: 'prof-1' }, { utilisateurId: 'eleve-1' }],
        },
      },
      select: expect.any(Object),
    });
    expect(created.id).toBe('disc-1');
    expect(gateway.emitDiscussionCreated).not.toHaveBeenCalled();

    service.notifierCreation(created, ['prof-1', 'eleve-1']);
    expect(gateway.emitDiscussionCreated).toHaveBeenCalledWith(discussion);
    expect(gateway.emitMembersChanged).toHaveBeenCalledWith('disc-1', [
      'prof-1',
      'eleve-1',
    ]);
  });

  it('crée une discussion EVENEMENT et notifie immédiatement hors transaction', async () => {
    const created = await service.creerPourClubEvenement({
      clubEvenementId: 'event-1',
      etablissementId: ETAB,
      nom: 'Journée sportive',
      type: 'EVENEMENT' as any,
      utilisateurIds: ['prof-1'],
    });
    expect(prisma.discussion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'EVENEMENT', referenceId: 'event-1' }),
      }),
    );
    expect(gateway.emitDiscussionCreated).toHaveBeenCalledWith(created);
  });

  it('ajoute et retire les membres pour refléter les adhésions', async () => {
    prisma.discussionMembre.findMany.mockResolvedValue([
      { utilisateurId: 'prof-1' },
      { utilisateurId: 'eleve-sortant' },
    ]);

    await service.synchroniserMembres('club-1', ETAB);

    expect(prisma.discussion.findFirst).toHaveBeenCalledWith({
      where: {
        etablissementId: ETAB,
        referenceId: 'club-1',
        type: 'CLUB',
      },
      select: expect.any(Object),
    });
    expect(prisma.discussionMembre.createMany).toHaveBeenCalledWith({
      data: [{ discussionId: 'disc-1', utilisateurId: 'eleve-1' }],
      skipDuplicates: true,
    });
    expect(prisma.discussionMembre.deleteMany).toHaveBeenCalledWith({
      where: {
        discussionId: 'disc-1',
        utilisateurId: { in: ['eleve-sortant'] },
      },
    });
    expect(gateway.emitDiscussionCreated).toHaveBeenCalledWith(discussion);
    expect(gateway.emitMembersChanged).toHaveBeenCalledWith('disc-1', [
      'eleve-1',
      'eleve-sortant',
    ]);
  });

  it('ne notifie rien si les membres sont déjà à jour', async () => {
    prisma.discussionMembre.findMany.mockResolvedValue([
      { utilisateurId: 'prof-1' },
      { utilisateurId: 'eleve-1' },
    ]);
    await service.synchroniserMembres('club-1', ETAB);
    expect(prisma.discussionMembre.createMany).not.toHaveBeenCalled();
    expect(prisma.discussionMembre.deleteMany).not.toHaveBeenCalled();
    expect(gateway.emitMembersChanged).not.toHaveBeenCalled();
  });

  it('ignore un club hors établissement ou sans discussion', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue(null);
    await service.synchroniserMembres('club-1', ETAB);
    expect(prisma.discussion.findFirst).not.toHaveBeenCalled();

    prisma.clubEvenement.findFirst.mockResolvedValue({
      id: 'club-1',
      type: 'CLUB',
      responsableId: 'prof-1',
      membres: [],
      organisateurs: [],
    });
    prisma.discussion.findFirst.mockResolvedValue(null);
    await service.synchroniserMembres('club-1', ETAB);
    expect(prisma.discussionMembre.findMany).not.toHaveBeenCalled();
  });

  it('met à jour le nom de la discussion si le club est renommé', async () => {
    prisma.discussion.findMany.mockResolvedValue([
      { id: 'disc-1', nom: 'Ancien nom' },
      { id: 'disc-2', nom: 'Nouveau nom' },
    ]);
    await service.synchroniserNom('club-1', ETAB, 'Nouveau nom');
    expect(prisma.discussion.update).toHaveBeenCalledTimes(1);
    expect(prisma.discussion.update).toHaveBeenCalledWith({
      where: { id: 'disc-1' },
      data: { nom: 'Nouveau nom' },
    });
    expect(gateway.emitDiscussionUpdated).toHaveBeenCalledWith('disc-1', ETAB);
  });

  it('supprime la discussion et notifie sa disparition', async () => {
    await service.supprimerPourClubEvenement('club-1', ETAB);
    expect(prisma.discussion.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['disc-1'] } },
    });
    expect(gateway.emitDiscussionDeleted).toHaveBeenCalledWith('disc-1', ETAB);
  });
});
