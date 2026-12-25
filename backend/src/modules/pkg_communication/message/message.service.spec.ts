import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { MinioService } from '../../../storage/minio.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionService } from '../discussion/discussion.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';
import { NotificationService } from '../notifications/notification.service';
import { MessageService } from './message.service';

const ETAB = 'etab-1';
const eleve: JwtPayload = {
  sub: 'eleve-1',
  email: 'eleve@example.com',
  role: 'ELEVE',
  etablissementId: ETAB,
};
const autreEleve: JwtPayload = { ...eleve, sub: 'eleve-2' };
const directeur: JwtPayload = {
  ...eleve,
  sub: 'dir-1',
  role: 'DIRECTEUR',
};

const makePrisma = () => ({
  message: {
    create: jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({ id: 'msg-1', ...data }),
    ),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue({
      id: 'msg-1',
      expediteurId: 'eleve-1',
      discussionId: 'disc-1',
      contenu: 'Bonjour',
    }),
    update: jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({ id: 'msg-1', ...data }),
    ),
    delete: jest.fn().mockResolvedValue({ id: 'msg-1' }),
  },
});

describe('MessageService', () => {
  let service: MessageService;
  let prisma: ReturnType<typeof makePrisma>;
  let discussionService: { assertAccessible: jest.Mock; scopeWhere: jest.Mock };
  let gateway: Record<string, jest.Mock>;
  let minio: { upload: jest.Mock; deleteByUrl: jest.Mock };

  beforeEach(async () => {
    minio = {
      upload: jest
        .fn()
        .mockResolvedValue('http://localhost:9000/cours/messagerie/etab-1/disc-1/uuid-document.pdf'),
      deleteByUrl: jest.fn().mockResolvedValue(undefined),
    };
    prisma = makePrisma();
    discussionService = {
      assertAccessible: jest.fn().mockResolvedValue({ id: 'disc-1' }),
      scopeWhere: jest.fn().mockReturnValue({ etablissementId: ETAB }),
    };
    gateway = {
      emitMessageCreated: jest.fn(),
      emitMessageUpdated: jest.fn(),
      emitMessageDeleted: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessageService,
        { provide: PrismaService, useValue: prisma },
        { provide: DiscussionService, useValue: discussionService },
        { provide: MessagerieGateway, useValue: gateway },
        { provide: MinioService, useValue: minio },
        {
          provide: NotificationService,
          useValue: { notifyNewMessage: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<MessageService>(MessageService);
  });

  it('utilise le token comme expéditeur après vérification de la discussion', async () => {
    const result = await service.create(
      { discussionId: 'disc-1', contenu: 'Bonjour' },
      eleve,
    );

    expect(discussionService.assertAccessible).toHaveBeenCalledWith(
      'disc-1',
      eleve,
    );
    expect(prisma.message.create.mock.calls[0][0].data).toEqual({
      discussionId: 'disc-1',
      expediteurId: 'eleve-1',
      contenu: 'Bonjour',
    });
    expect(result.contenu).toBe('Bonjour');
    expect(gateway.emitMessageCreated).toHaveBeenCalledWith(result);
  });

  const fakeFile = (overrides: Record<string, unknown> = {}) =>
    ({
      buffer: Buffer.from('contenu'),
      size: 7,
      mimetype: 'application/pdf',
      originalname: 'rapport.pdf',
      ...overrides,
    }) as Express.Multer.File;

  it('téléverse la pièce jointe dans MinIO et enregistre son URL', async () => {
    const result = await service.createWithFile(
      { discussionId: 'disc-1', contenu: 'Voir pièce jointe' },
      fakeFile(),
      eleve,
    );

    expect(discussionService.assertAccessible).toHaveBeenCalledWith(
      'disc-1',
      eleve,
    );
    expect(minio.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^messagerie\/etab-1\/disc-1\/.+-rapport\.pdf$/),
      expect.objectContaining({ mimetype: 'application/pdf' }),
    );
    expect(result.fichierJoint).toBe(
      'http://localhost:9000/cours/messagerie/etab-1/disc-1/uuid-document.pdf',
    );
    expect(gateway.emitMessageCreated).toHaveBeenCalledWith(result);
  });

  it('rejette un format de pièce jointe non supporté', async () => {
    await expect(
      service.createWithFile(
        { discussionId: 'disc-1' },
        fakeFile({ mimetype: 'application/x-msdownload', originalname: 'virus.exe' }),
        eleve,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(minio.upload).not.toHaveBeenCalled();
  });

  it('rejette une pièce jointe vide ou trop volumineuse', async () => {
    await expect(
      service.createWithFile(
        { discussionId: 'disc-1' },
        fakeFile({ size: 0 }),
        eleve,
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.createWithFile(
        { discussionId: 'disc-1' },
        fakeFile({ size: 11 * 1024 * 1024 }),
        eleve,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('supprime la pièce jointe MinIO lors de la suppression du message', async () => {
    prisma.message.findFirst.mockResolvedValue({
      id: 'msg-1',
      expediteurId: 'eleve-1',
      discussionId: 'disc-1',
      fichierJoint: 'http://localhost:9000/cours/messagerie/fichier.pdf',
    });

    await service.remove('msg-1', eleve);
    expect(minio.deleteByUrl).toHaveBeenCalledWith(
      'http://localhost:9000/cours/messagerie/fichier.pdf',
    );
    expect(gateway.emitMessageDeleted).toHaveBeenCalledWith({
      id: 'msg-1',
      discussionId: 'disc-1',
    });
  });

  it('liste les messages d’une discussion accessible', async () => {
    await service.findByDiscussion('disc-1', eleve);
    expect(discussionService.assertAccessible).toHaveBeenCalledWith(
      'disc-1',
      eleve,
    );
    expect(prisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { discussionId: 'disc-1' } }),
    );
  });

  it('refuse la modification d’un message d’un autre élève', async () => {
    await expect(
      service.update('msg-1', { contenu: 'Modifié' }, autreEleve),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permet à la direction de modérer un message', async () => {
    await service.update('msg-1', { contenu: 'Modéré' }, directeur);
    expect(prisma.message.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { contenu: 'Modéré' } }),
    );
  });

  it('renvoie NotFound pour un message hors périmètre', async () => {
    prisma.message.findFirst.mockResolvedValue(null);
    await expect(service.findOne('msg-1', eleve)).rejects.toThrow(
      NotFoundException,
    );
  });
});
