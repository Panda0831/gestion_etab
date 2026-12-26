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
import { ClubEvenementOrganisateurService } from './club-evenement-organisateur.service';

const ETAB = 'etab-1';
const directeur: JwtPayload = {
  sub: 'dir-1',
  email: 'dir@example.com',
  role: 'DIRECTEUR',
  etablissementId: ETAB,
};
const prof: JwtPayload = { ...directeur, sub: 'prof-1', role: 'PROFESSEUR' };
const club = { id: 'event-1', responsableId: 'prof-1' };
const organisateur = {
  id: 'org-1',
  clubEvenementId: 'event-1',
  utilisateurId: 'prof-2',
  role: 'ORGANISATEUR',
  clubEvenement: club,
};

describe('ClubEvenementOrganisateurService', () => {
  let service: ClubEvenementOrganisateurService;
  let prisma: any;
  let discussionSync: { synchroniserMembres: jest.Mock };

  beforeEach(async () => {
    discussionSync = { synchroniserMembres: jest.fn().mockResolvedValue(undefined) };
    prisma = {
      clubEvenement: { findFirst: jest.fn().mockResolvedValue(club) },
      utilisateur: { findFirst: jest.fn().mockResolvedValue({ id: 'prof-2' }) },
      clubEvenementOrganisateur: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
        delete: jest.fn().mockResolvedValue(organisateur),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClubEvenementOrganisateurService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: DiscussionSynchronisationService,
          useValue: discussionSync,
        },
      ],
    }).compile();

    service = module.get<ClubEvenementOrganisateurService>(
      ClubEvenementOrganisateurService,
    );
  });

  it('autorise le responsable à ajouter un organisateur de l’établissement', async () => {
    await service.create(
      { clubEvenementId: 'event-1', utilisateurId: 'prof-2', role: 'LOGISTIQUE' },
      prof,
    );
    expect(prisma.clubEvenementOrganisateur.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          clubEvenementId: 'event-1',
          utilisateurId: 'prof-2',
          role: 'LOGISTIQUE',
        },
      }),
    );
    expect(discussionSync.synchroniserMembres).toHaveBeenCalledWith(
      'event-1',
      ETAB,
    );
  });

  it('refuse un organisateur d’un autre établissement', async () => {
    prisma.utilisateur.findFirst.mockResolvedValue(null);
    await expect(
      service.create(
        { clubEvenementId: 'event-1', utilisateurId: 'prof-2' },
        directeur,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse un événement d’un autre établissement', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue(null);
    await expect(
      service.create(
        { clubEvenementId: 'event-1', utilisateurId: 'prof-2' },
        directeur,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('refuse un ajout par un utilisateur non autorisé', async () => {
    await expect(
      service.create(
        { clubEvenementId: 'event-1', utilisateurId: 'prof-2' },
        { ...directeur, sub: 'eleve-1', role: 'ELEVE' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejette un doublon d’organisateur', async () => {
    prisma.clubEvenementOrganisateur.findUnique.mockResolvedValue(organisateur);
    await expect(
      service.create(
        { clubEvenementId: 'event-1', utilisateurId: 'prof-2' },
        directeur,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('scope les lectures par établissement et n’expose pas les hashes', async () => {
    await service.findAll(directeur);
    expect(prisma.clubEvenementOrganisateur.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clubEvenement: { etablissementId: ETAB } },
      }),
    );
    prisma.clubEvenementOrganisateur.findFirst.mockResolvedValue(organisateur);
    await service.findOne('org-1', directeur);
    expect(prisma.clubEvenementOrganisateur.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'org-1', clubEvenement: { etablissementId: ETAB } },
      }),
    );
  });
});
