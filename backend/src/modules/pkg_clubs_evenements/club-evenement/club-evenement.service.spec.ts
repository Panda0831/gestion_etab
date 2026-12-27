import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionSynchronisationService } from '../../pkg_communication/discussion/discussion-synchronisation.service';
import { ClubEvenementService } from './club-evenement.service';
import { CreateClubEvenementDto } from './dto/create-club-evenement.dto';

const ETAB = 'etab-1';
const directeur: JwtPayload = {
  sub: 'dir-1',
  email: 'dir@example.com',
  role: 'DIRECTEUR',
  etablissementId: ETAB,
};
const eleve: JwtPayload = {
  ...directeur,
  sub: 'eleve-1',
  role: 'ELEVE',
};

describe('ClubEvenementService', () => {
  let service: ClubEvenementService;
  let prisma: any;
  let tx: any;
  let discussionSync: Record<string, jest.Mock>;

  beforeEach(async () => {
    discussionSync = {
      creerPourClubEvenement: jest.fn().mockImplementation((p: any) =>
        Promise.resolve({
          id: 'disc-1',
          etablissementId: p.etablissementId,
          nom: p.nom,
          type: p.type,
        }),
      ),
      notifierCreation: jest.fn(),
      synchroniserMembres: jest.fn().mockResolvedValue(undefined),
      synchroniserNom: jest.fn().mockResolvedValue(undefined),
      supprimerPourClubEvenement: jest.fn().mockResolvedValue(undefined),
    };
    tx = {
      clubEvenement: {
        create: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      clubEvenementMembre: { createMany: jest.fn() },
      clubEvenementOrganisateur: { createMany: jest.fn() },
    };
    prisma = {
      utilisateur: { count: jest.fn().mockResolvedValue(1) },
      $transaction: jest.fn((cb: (t: any) => Promise<unknown>) => cb(tx)),
      clubEvenement: {
        findFirst: jest.fn().mockResolvedValue({ id: 'club-1' }),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    tx.clubEvenement.create.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'club-1', ...data }),
    );
    tx.clubEvenement.findUniqueOrThrow.mockImplementation(({ where }: any) =>
      Promise.resolve({ id: where.id }),
    );
    tx.clubEvenementMembre.createMany.mockResolvedValue({ count: 0 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClubEvenementService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: DiscussionSynchronisationService,
          useValue: discussionSync,
        },
      ],
    }).compile();

    service = module.get<ClubEvenementService>(ClubEvenementService);
  });

  const dto: CreateClubEvenementDto = {
    nom: 'Club robotique',
    description: 'Construction de robots',
    responsableId: 'prof-1',
    membres: [
      { utilisateurId: 'eleve-1', role: 'MEMBRE' as any },
      { utilisateurId: 'eleve-2', role: 'BUREAU' as any },
    ],
  };

  it('crée le club, ajoute le responsable en BUREAU et les membres initiaux', async () => {
    prisma.utilisateur.count.mockResolvedValue(3);

    const result = await service.create(dto, directeur);

    expect(prisma.utilisateur.count).toHaveBeenCalledWith({
      where: {
        id: { in: ['eleve-1', 'eleve-2', 'prof-1'] },
        etablissementId: ETAB,
      },
    });
    expect(tx.clubEvenement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          etablissementId: ETAB,
          nom: 'Club robotique',
          description: 'Construction de robots',
          type: 'CLUB',
          statut: 'EN_PREPARATION',
          responsableId: 'prof-1',
        }),
      }),
    );
    expect(tx.clubEvenementMembre.createMany).toHaveBeenCalledWith({
      data: [
        { clubEvenementId: 'club-1', utilisateurId: 'eleve-1', role: 'MEMBRE' },
        { clubEvenementId: 'club-1', utilisateurId: 'eleve-2', role: 'BUREAU' },
        { clubEvenementId: 'club-1', utilisateurId: 'prof-1', role: 'BUREAU' },
      ],
    });
    expect(result.id).toBe('club-1');
    expect(discussionSync.creerPourClubEvenement).toHaveBeenCalledWith({
      tx,
      clubEvenementId: 'club-1',
      etablissementId: ETAB,
      nom: 'Club robotique',
      type: 'CLUB',
      utilisateurIds: ['eleve-1', 'eleve-2', 'prof-1'],
    });
    expect(discussionSync.notifierCreation).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'disc-1' }),
      ['eleve-1', 'eleve-2', 'prof-1'],
    );
  });

  it('promet le responsable en BUREAU même s’il figure comme MEMBRE', async () => {
    prisma.utilisateur.count.mockResolvedValue(1);
    await service.create(
      {
        nom: 'Club photo',
        responsableId: 'eleve-1',
        membres: [{ utilisateurId: 'eleve-1', role: 'MEMBRE' as any }],
      },
      directeur,
    );
    expect(tx.clubEvenementMembre.createMany).toHaveBeenCalledWith({
      data: [
        { clubEvenementId: 'club-1', utilisateurId: 'eleve-1', role: 'BUREAU' },
      ],
    });
  });

  it('refuse un responsable ou un membre d’un autre établissement', async () => {
    prisma.utilisateur.count.mockResolvedValue(2);
    await expect(service.create(dto, directeur)).rejects.toThrow(
      BadRequestException,
    );
    expect(tx.clubEvenement.create).not.toHaveBeenCalled();
  });

  it('interdit à un élève de désigner un autre responsable ou d’ajouter des membres', async () => {
    await expect(service.create(dto, eleve)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.create({ nom: 'Club', responsableId: 'eleve-1', statut: 'VALIDE' }, eleve),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permet à un élève de proposer un club dont il est responsable', async () => {
    await service.create({ nom: 'Club échecs', responsableId: 'eleve-1' }, eleve);
    expect(tx.clubEvenementMembre.createMany).toHaveBeenCalledWith({
      data: [
        { clubEvenementId: 'club-1', utilisateurId: 'eleve-1', role: 'BUREAU' },
      ],
    });
  });

  it('scope la lecture par établissement', async () => {
    await service.findOne('club-1', ETAB);
    expect(prisma.clubEvenement.findFirst).toHaveBeenCalledWith({
      where: { id: 'club-1', etablissementId: ETAB },
      include: expect.any(Object),
    });
    prisma.clubEvenement.findFirst.mockResolvedValue(null);
    await expect(service.findOne('club-1', ETAB)).rejects.toThrow(
      NotFoundException,
    );
  });

  const evenementDto = {
    nom: 'Journée sportive',
    description: 'Tournoi inter-classes',
    dateDebut: '2027-03-10T08:00:00.000Z',
    dateFin: '2027-03-10T17:00:00.000Z',
    lieu: 'Gymnase',
    budgetEstime: 450.5,
    responsableId: 'prof-1',
    organisateurs: [
      { utilisateurId: 'prof-2', role: 'COORDINATION' },
      { utilisateurId: 'prof-1', role: 'ORGANISATEUR' },
    ],
  };

  it('crée un événement avec dates, lieu, budget et organisateurs', async () => {
    prisma.utilisateur.count.mockResolvedValue(2);

    const result = await service.createEvenement(evenementDto, directeur);

    expect(prisma.utilisateur.count).toHaveBeenCalledWith({
      where: {
        id: { in: ['prof-2', 'prof-1'] },
        etablissementId: ETAB,
      },
    });
    expect(tx.clubEvenement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        etablissementId: ETAB,
        nom: 'Journée sportive',
        description: 'Tournoi inter-classes',
        type: 'EVENEMENT',
        dateDebut: new Date(evenementDto.dateDebut),
        dateFin: new Date(evenementDto.dateFin),
        lieu: 'Gymnase',
        budgetEstime: 450.5,
        statut: 'EN_PREPARATION',
        responsableId: 'prof-1',
      }),
    });
    expect(tx.clubEvenementOrganisateur.createMany).toHaveBeenCalledWith({
      data: [
        {
          clubEvenementId: 'club-1',
          utilisateurId: 'prof-2',
          role: 'COORDINATION',
        },
        {
          clubEvenementId: 'club-1',
          utilisateurId: 'prof-1',
          role: 'RESPONSABLE',
        },
      ],
    });
    expect(result.id).toBe('club-1');
    expect(discussionSync.creerPourClubEvenement).toHaveBeenCalledWith({
      tx,
      clubEvenementId: 'club-1',
      etablissementId: ETAB,
      nom: 'Journée sportive',
      type: 'EVENEMENT',
      utilisateurIds: ['prof-2', 'prof-1'],
    });
    expect(discussionSync.notifierCreation).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'disc-1' }),
      ['prof-2', 'prof-1'],
    );
  });

  it('rejette une date de fin antérieure au début', async () => {
    await expect(
      service.createEvenement(
        { ...evenementDto, dateFin: '2027-03-09T08:00:00.000Z' },
        directeur,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(tx.clubEvenement.create).not.toHaveBeenCalled();
  });

  it('rejette un budget négatif', async () => {
    await expect(
      service.createEvenement({ ...evenementDto, budgetEstime: -10 }, directeur),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejette un organisateur hors établissement', async () => {
    prisma.utilisateur.count.mockResolvedValue(1);
    await expect(
      service.createEvenement(evenementDto, directeur),
    ).rejects.toThrow(BadRequestException);
    expect(tx.clubEvenement.create).not.toHaveBeenCalled();
  });

  it('utilise le créateur comme responsable par défaut', async () => {
    const { responsableId, ...sansResponsable } = evenementDto;
    expect(responsableId).toBeDefined();
    prisma.utilisateur.count.mockResolvedValue(2);
    await service.createEvenement(
      { ...sansResponsable, organisateurs: [{ utilisateurId: 'prof-2' }] },
      directeur,
    );
    expect(tx.clubEvenement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ responsableId: 'dir-1' }),
      }),
    );
    expect(tx.clubEvenementOrganisateur.createMany).toHaveBeenCalledWith({
      data: [
        {
          clubEvenementId: 'club-1',
          utilisateurId: 'prof-2',
          role: 'ORGANISATEUR',
        },
        {
          clubEvenementId: 'club-1',
          utilisateurId: 'dir-1',
          role: 'RESPONSABLE',
        },
      ],
    });
  });

  it('permet au Directeur de valider puis d’annuler un événement', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      id: 'event-1',
      type: 'EVENEMENT',
      statut: 'EN_PREPARATION',
    });
    prisma.clubEvenement.update.mockResolvedValue({ id: 'event-1', statut: 'VALIDE' });

    await service.changerStatut('event-1', 'VALIDE', directeur);
    expect(prisma.clubEvenement.update).toHaveBeenCalledWith({
      where: { id: 'event-1' },
      data: { statut: 'VALIDE' },
    });

    prisma.clubEvenement.findFirst.mockResolvedValue({
      id: 'event-1',
      type: 'EVENEMENT',
      statut: 'VALIDE',
    });
    await service.changerStatut('event-1', 'ANNULE', directeur);
    expect(prisma.clubEvenement.update).toHaveBeenLastCalledWith({
      where: { id: 'event-1' },
      data: { statut: 'ANNULE' },
    });
  });

  it('réserve la validation d’un événement au Directeur', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      id: 'event-1',
      type: 'EVENEMENT',
      statut: 'EN_PREPARATION',
    });
    await expect(
      service.changerStatut('event-1', 'VALIDE', {
        ...directeur,
        role: 'SECRETAIRE',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.clubEvenement.update).not.toHaveBeenCalled();
  });

  it('autorise le secrétariat à valider une demande de club', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      id: 'club-1',
      type: 'CLUB',
      statut: 'EN_PREPARATION',
    });
    await service.changerStatut('club-1', 'VALIDE', {
      ...directeur,
      role: 'SECRETAIRE',
    });
    expect(prisma.clubEvenement.update).toHaveBeenCalledWith({
      where: { id: 'club-1' },
      data: { statut: 'VALIDE' },
    });
  });

  it('refuse les transitions de statut invalides', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      id: 'event-1',
      type: 'EVENEMENT',
      statut: 'ANNULE',
    });
    await expect(
      service.changerStatut('event-1', 'VALIDE', directeur),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.changerStatut('event-1', 'ANNULE', directeur),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.clubEvenement.update).not.toHaveBeenCalled();
  });

  it('synchronise le nom et supprime la discussion associée au club', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      id: 'club-1',
      nom: 'Ancien nom',
      type: 'CLUB',
    });
    prisma.clubEvenement.update.mockResolvedValue({
      id: 'club-1',
      nom: 'Nouveau nom',
    });
    prisma.clubEvenement.delete.mockResolvedValue({ id: 'club-1' });

    await service.update('club-1', ETAB, { nom: 'Nouveau nom' });
    expect(discussionSync.synchroniserNom).toHaveBeenCalledWith(
      'club-1',
      ETAB,
      'Nouveau nom',
    );

    await service.remove('club-1', ETAB);
    expect(discussionSync.supprimerPourClubEvenement).toHaveBeenCalledWith(
      'club-1',
      ETAB,
    );
  });

  it('empêche un utilisateur de consulter les clubs d’un autre', async () => {
    await expect(
      service.findByUtilisateur('autre-1', 'CLUB', eleve),
    ).rejects.toThrow(ForbiddenException);
    await service.findByUtilisateur('eleve-1', 'CLUB', eleve);
    expect(prisma.clubEvenement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ etablissementId: ETAB }),
      }),
    );
  });
});
