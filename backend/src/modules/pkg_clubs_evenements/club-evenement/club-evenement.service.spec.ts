import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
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

  beforeEach(async () => {
    tx = {
      clubEvenement: {
        create: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      clubEvenementMembre: { createMany: jest.fn() },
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
