import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { ActiviteService } from './activite.service';

const ETAB = 'etab-1';
const directeur: JwtPayload = {
  sub: 'dir-1',
  email: 'dir@example.com',
  role: 'DIRECTEUR',
  etablissementId: ETAB,
};
const eleve: JwtPayload = { ...directeur, sub: 'eleve-1', role: 'ELEVE' };
const club = {
  id: 'club-1',
  nom: 'Robotique',
  type: 'CLUB',
  statut: 'VALIDE',
  responsableId: 'prof-1',
};
const activite = {
  id: 'act-1',
  clubEvenementId: 'club-1',
  titre: 'Atelier soudure',
  description: 'Initiation',
  dateActivite: new Date('2027-04-02T14:00:00.000Z'),
  lieu: 'Atelier 2',
};

describe('ActiviteService', () => {
  let service: ActiviteService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      clubEvenement: { findFirst: jest.fn().mockResolvedValue(club) },
      clubEvenementMembre: { findFirst: jest.fn().mockResolvedValue(null) },
      clubEvenementOrganisateur: { findFirst: jest.fn().mockResolvedValue(null) },
      activite: {
        findFirst: jest.fn().mockResolvedValue(activite),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
        delete: jest.fn().mockResolvedValue(activite),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActiviteService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ActiviteService>(ActiviteService);
  });

  const dto = {
    clubEvenementId: 'club-1',
    titre: 'Atelier soudure',
    description: 'Initiation',
    dateActivite: '2027-04-02T14:00:00.000Z',
    lieu: 'Atelier 2',
  };

  it('crée une activité pour la direction de l’établissement', async () => {
    await service.create(dto, directeur);
    expect(prisma.clubEvenement.findFirst).toHaveBeenCalledWith({
      where: { id: 'club-1', etablissementId: ETAB },
      select: { id: true, type: true, responsableId: true },
    });
    expect(prisma.activite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          clubEvenementId: 'club-1',
          titre: 'Atelier soudure',
          dateActivite: new Date(dto.dateActivite),
          lieu: 'Atelier 2',
        }),
      }),
    );
  });

  it('autorise le bureau du club à programmer une activité', async () => {
    prisma.clubEvenementMembre.findFirst.mockResolvedValue({
      id: 'm-1',
      role: 'BUREAU',
    });
    await service.create(dto, { ...eleve, sub: 'bureau-1' });
    expect(prisma.activite.create).toHaveBeenCalled();
  });

  it('refuse un titre vide', async () => {
    await expect(service.create({ ...dto, titre: '   ' }, directeur)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuse un club d’un autre établissement', async () => {
    prisma.clubEvenement.findFirst.mockResolvedValue(null);
    await expect(service.create(dto, directeur)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('refuse un simple membre ou un élève extérieur au club', async () => {
    await expect(service.create(dto, eleve)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.activite.create).not.toHaveBeenCalled();
  });

  it('retourne l’agenda trié par date et vérifie le club demandé', async () => {
    await service.findAll(directeur, 'club-1');
    expect(prisma.clubEvenement.findFirst).toHaveBeenCalled();
    expect(prisma.activite.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clubEvenementId: 'club-1' },
        orderBy: { dateActivite: 'asc' },
      }),
    );
    await service.findAll(directeur);
    expect(prisma.activite.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { clubEvenement: { etablissementId: ETAB } },
        orderBy: { dateActivite: 'asc' },
      }),
    );
  });

  it('scope la lecture, la modification et la suppression', async () => {
    await service.findOne('act-1', directeur);
    expect(prisma.activite.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'act-1',
          clubEvenement: { etablissementId: ETAB },
        },
      }),
    );
    await service.update('act-1', { lieu: 'Salle B12' }, directeur);
    expect(prisma.activite.update).toHaveBeenCalledWith({
      where: { id: 'act-1' },
      data: { lieu: 'Salle B12' },
      include: expect.any(Object),
    });
    await service.remove('act-1', directeur);
    expect(prisma.activite.delete).toHaveBeenCalledWith({
      where: { id: 'act-1' },
    });
  });
});
