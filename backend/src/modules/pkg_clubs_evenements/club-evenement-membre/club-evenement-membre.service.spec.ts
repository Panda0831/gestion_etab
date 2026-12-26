import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionSynchronisationService } from '../../pkg_communication/discussion/discussion-synchronisation.service';
import { ClubEvenementMembreService } from './club-evenement-membre.service';

const ETAB = 'etab-1';
const eleve: JwtPayload = {
  sub: 'eleve-1',
  email: 'eleve@example.com',
  role: 'ELEVE',
  etablissementId: ETAB,
};
const directeur: JwtPayload = {
  ...eleve,
  sub: 'dir-1',
  role: 'DIRECTEUR',
};
const club = {
  id: 'club-1',
  nom: 'Robotique',
  type: 'CLUB',
  statut: 'VALIDE',
  dateFin: null,
  etablissementId: ETAB,
  responsableId: 'prof-1',
};
const adhesion = {
  id: 'membre-1',
  clubEvenementId: 'club-1',
  utilisateurId: 'eleve-2',
  role: 'MEMBRE',
  clubEvenement: club,
  utilisateur: { id: 'eleve-2', nom: 'Dupont', prenom: 'Alice', email: 'a@x.com' },
};

describe('ClubEvenementMembreService', () => {
  let service: ClubEvenementMembreService;
  let prisma: any;
  let discussionSync: { synchroniserMembres: jest.Mock };

  beforeEach(async () => {
    discussionSync = { synchroniserMembres: jest.fn().mockResolvedValue(undefined) };
    prisma = {
      clubEvenement: { findFirst: jest.fn().mockResolvedValue(club) },
      utilisateur: { findFirst: jest.fn().mockResolvedValue({ id: 'eleve-1' }) },
      clubEvenementMembre: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
        delete: jest.fn().mockResolvedValue(adhesion),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClubEvenementMembreService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: DiscussionSynchronisationService,
          useValue: discussionSync,
        },
      ],
    }).compile();

    service = module.get<ClubEvenementMembreService>(ClubEvenementMembreService);
  });

  it('permet à un élève de rejoindre un club en tant que MEMBRE', async () => {
    await service.create(
      { clubEvenementId: 'club-1', utilisateurId: 'eleve-1' },
      eleve,
    );
    expect(prisma.clubEvenementMembre.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          clubEvenementId: 'club-1',
          utilisateurId: 'eleve-1',
          role: 'MEMBRE',
        },
      }),
    );
    expect(discussionSync.synchroniserMembres).toHaveBeenCalledWith(
      'club-1',
      ETAB,
    );
  });

  it('empêche l’auto-promotion au rôle BUREAU', async () => {
    await service.create(
      { clubEvenementId: 'club-1', utilisateurId: 'eleve-1', role: 'BUREAU' as any },
      eleve,
    );
    expect(prisma.clubEvenementMembre.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ role: 'MEMBRE' }) }),
    );
  });

  it('refuse d’ajouter un autre utilisateur à un élève simple', async () => {
    await expect(
      service.create(
        { clubEvenementId: 'club-1', utilisateurId: 'eleve-2', role: 'BUREAU' as any },
        eleve,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('autorise la direction à nommer un BUREAU dans son établissement', async () => {
    await service.create(
      { clubEvenementId: 'club-1', utilisateurId: 'eleve-2', role: 'BUREAU' as any },
      directeur,
    );
    expect(prisma.clubEvenementMembre.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ role: 'BUREAU' }) }),
    );
  });

  it('rejette un club ou un utilisateur hors établissement', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue(null);
    await expect(
      service.create({ clubEvenementId: 'club-1', utilisateurId: 'eleve-2' }, directeur),
    ).rejects.toThrow(NotFoundException);

    prisma.clubEvenement.findFirst.mockResolvedValue(club);
    prisma.utilisateur.findFirst.mockResolvedValue(null);
    await expect(
      service.create({ clubEvenementId: 'club-1', utilisateurId: 'eleve-2' }, directeur),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse l’adhésion à un club ou événement non validé', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      ...club,
      statut: 'EN_PREPARATION',
    });
    await expect(
      service.create({ clubEvenementId: 'club-1', utilisateurId: 'eleve-1' }, eleve),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.clubEvenementMembre.create).not.toHaveBeenCalled();
  });

  it('refuse l’inscription à un événement terminé', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      ...club,
      type: 'EVENEMENT',
      dateFin: new Date('2020-01-01T00:00:00.000Z'),
    });
    await expect(
      service.create({ clubEvenementId: 'club-1', utilisateurId: 'eleve-1' }, eleve),
    ).rejects.toThrow(BadRequestException);
  });

  it('permet à un élève de s’inscrire à un événement validé', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue({
      ...club,
      type: 'EVENEMENT',
      dateFin: new Date('2099-01-01T00:00:00.000Z'),
    });
    await service.create(
      { clubEvenementId: 'club-1', utilisateurId: 'eleve-1' },
      eleve,
    );
    expect(prisma.clubEvenementMembre.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ role: 'MEMBRE' }),
      }),
    );
  });

  it('rejette une double adhésion', async () => {
    prisma.clubEvenementMembre.findUnique.mockResolvedValue(adhesion);
    await expect(
      service.create({ clubEvenementId: 'club-1', utilisateurId: 'eleve-2' }, directeur),
    ).rejects.toThrow(ConflictException);
  });

  it('scope findOne et findAll par établissement', async () => {
    await service.findAll(directeur);
    expect(prisma.clubEvenementMembre.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clubEvenement: { etablissementId: ETAB } },
      }),
    );
    prisma.clubEvenementMembre.findFirst.mockResolvedValue(adhesion);
    await service.findOne('membre-1', directeur);
    expect(prisma.clubEvenementMembre.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'membre-1', clubEvenement: { etablissementId: ETAB } },
      }),
    );
  });

  it('protège le rôle BUREAU du responsable', async () => {
    prisma.clubEvenementMembre.findFirst.mockResolvedValue({
      ...adhesion,
      utilisateurId: 'prof-1',
    });
    await expect(
      service.update('membre-1', { role: 'MEMBRE' as any }, directeur),
    ).rejects.toThrow(BadRequestException);
  });

  it('permet à un membre de quitter le club mais pas au responsable', async () => {
    prisma.clubEvenementMembre.findFirst.mockResolvedValue({
      ...adhesion,
      utilisateurId: 'eleve-2',
    });
    await service.remove('membre-1', {
      ...eleve,
      sub: 'eleve-2',
    });
    expect(prisma.clubEvenementMembre.delete).toHaveBeenCalledWith({
      where: { id: 'membre-1' },
    });
    expect(discussionSync.synchroniserMembres).toHaveBeenCalledWith(
      'club-1',
      ETAB,
    );

    prisma.clubEvenementMembre.findFirst.mockResolvedValue({
      ...adhesion,
      utilisateurId: 'prof-1',
    });
    await expect(
      service.remove('membre-1', { ...eleve, sub: 'prof-1' }),
    ).rejects.toThrow(BadRequestException);
  });
});
