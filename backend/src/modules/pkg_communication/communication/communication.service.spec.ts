import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { NotificationService } from '../notifications/notification.service';
import { CommunicationService } from './communication.service';
import { CreateCommunicationDto } from './dto/create-communication.dto';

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

const annonceDto: CreateCommunicationDto = {
  type: 'ANNONCE',
  titre: 'Rentrée scolaire',
  contenu: 'Les cours débutent le 8 septembre.',
  visiblePublic: true,
};

describe('CommunicationService', () => {
  let service: CommunicationService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      communication: {
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'comm-1', ...data }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({
          id: 'comm-1',
          etablissementId: ETAB,
          destinataireId: 'eleve-1',
        }),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'comm-1', ...data }),
        ),
        delete: jest.fn().mockResolvedValue({ id: 'comm-1' }),
      },
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({ id: 'eleve-1' }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommunicationService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: NotificationService,
          useValue: { notifyCommunication: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<CommunicationService>(CommunicationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('publie une annonce avec l’établissement et l’auteur du token', async () => {
    const result = await service.create(annonceDto, directeur);

    expect(prisma.communication.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        etablissementId: ETAB,
        publiePar: 'dir-1',
        visiblePublic: true,
      }),
    );
    expect(result.titre).toBe('Rentrée scolaire');
  });

  it('interdit la publication à un élève', async () => {
    await expect(service.create(annonceDto, eleve)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.communication.create).not.toHaveBeenCalled();
  });

  it('exige un destinataire pour une notification privée', async () => {
    await expect(
      service.create(
        { type: 'NOTIFICATION', titre: 'Absence' },
        directeur,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse un destinataire d’un autre établissement', async () => {
    prisma.utilisateur.findFirst.mockResolvedValue(null);

    await expect(
      service.create(
        {
          type: 'NOTIFICATION',
          titre: 'Absence',
          destinataireId: 'eleve-1',
        },
        directeur,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('force une notification privée à ne pas être visible publiquement', async () => {
    await service.create(
      {
        type: 'NOTIFICATION',
        titre: 'Absence',
        destinataireId: 'eleve-1',
        visiblePublic: true,
      },
      directeur,
    );

    expect(prisma.communication.create.mock.calls[0][0].data.visiblePublic).toBe(
      false,
    );
  });

  it('limite la lecture d’un élève aux annonces publiques et à ses notifications', async () => {
    await service.findAll(eleve);
    expect(prisma.communication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          etablissementId: ETAB,
          OR: [{ visiblePublic: true }, { destinataireId: 'eleve-1' }],
        }),
      }),
    );
  });

  it('ne permet de marquer comme lu que ses propres notifications', async () => {
    prisma.communication.findFirst.mockResolvedValue(null);

    await expect(service.markAsRead('comm-1', eleve)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.communication.update).not.toHaveBeenCalled();
  });

  it('marque une notification reçue comme lue', async () => {
    const result = await service.markAsRead('comm-1', eleve);
    expect(prisma.communication.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'comm-1' }, data: { lu: true } }),
    );
    expect(result.lu).toBe(true);
  });

  it('limite les destinataires proposés à l’établissement du token', async () => {
    prisma.utilisateur.findMany = jest.fn().mockResolvedValue([]);

    await service.findDestinataires(directeur);

    expect(prisma.utilisateur.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { etablissementId: ETAB },
        select: expect.objectContaining({ id: true, nom: true }),
      }),
    );
  });

  it('refuse la liste des destinataires à un élève', async () => {
    await expect(service.findDestinataires(eleve)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
