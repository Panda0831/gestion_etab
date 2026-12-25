import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';
import { NotificationService } from './notification.service';

const mockSendMail = jest.fn().mockResolvedValue({ accepted: [] });
jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail: (...args: unknown[]) => mockSendMail(...args) }),
}));

const destinataires = [
  {
    id: 'eleve-1',
    email: 'eleve@example.com',
    nom: 'Dupont',
    prenom: 'Alice',
  },
  {
    id: 'parent-1',
    email: 'parent@example.com',
    nom: 'Dupont',
    prenom: 'Jean',
  },
];

describe('NotificationService', () => {
  let service: NotificationService;
  let prisma: any;
  let gateway: { emitNotification: jest.Mock; estConnecte: jest.Mock };
  const envBackup = { ...process.env };

  beforeEach(async () => {
    mockSendMail.mockClear();
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_FROM = 'no-reply@example.com';
    process.env.APP_URL = 'http://localhost:5173';

    prisma = {
      discussionMembre: {
        findMany: jest.fn().mockResolvedValue(
          destinataires.map((utilisateur) => ({ utilisateur })),
        ),
      },
      utilisateur: { findMany: jest.fn().mockResolvedValue(destinataires) },
    };
    gateway = {
      emitNotification: jest.fn(),
      estConnecte: jest.fn().mockReturnValue(false),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationService,
        { provide: PrismaService, useValue: prisma },
        { provide: MessagerieGateway, useValue: gateway },
      ],
    }).compile();

    service = module.get<NotificationService>(NotificationService);
  });

  afterEach(() => {
    process.env = { ...envBackup };
  });

  it('émet un push temps réel aux membres hors expéditeur', async () => {
    await service.notifyNewMessage({
      id: 'msg-1',
      discussionId: 'disc-1',
      expediteurId: 'prof-1',
      contenu: 'Bonjour à tous',
      expediteur: { nom: 'Martin', prenom: 'Claire' },
      discussion: { nom: 'Terminale A' },
    });

    expect(prisma.discussionMembre.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          discussionId: 'disc-1',
          utilisateurId: { not: 'prof-1' },
        }),
      }),
    );
    expect(gateway.emitNotification).toHaveBeenCalledTimes(2);
    expect(gateway.emitNotification).toHaveBeenCalledWith('eleve-1', {
      id: 'msg-1',
      type: 'MESSAGE',
      titre: 'Nouveau message · Terminale A',
      contenu: 'Claire Martin : Bonjour à tous',
      lien: '/messagerie',
    });
  });

  it('envoie un email uniquement aux destinataires hors ligne', async () => {
    gateway.estConnecte.mockImplementation((id: string) => id === 'eleve-1');

    await service.notifyNewMessage({
      id: 'msg-1',
      discussionId: 'disc-1',
      expediteurId: 'prof-1',
      contenu: 'Voir le document',
      fichierJoint: 'http://localhost:9000/cours/fichier.pdf',
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'parent@example.com',
        subject: 'Nouveau message · Discussion',
      }),
    );
  });

  it('n’envoie aucun email si SMTP n’est pas configuré', async () => {
    delete process.env.SMTP_HOST;
    await service.notifyCommunication({
      id: 'comm-1',
      etablissementId: 'etab-1',
      type: 'ANNONCE',
      titre: 'Rentrée',
      contenu: 'Les cours débutent lundi',
      publiePar: 'dir-1',
    });

    expect(gateway.emitNotification).toHaveBeenCalledTimes(2);
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it('cible uniquement le destinataire d’une notification privée', async () => {
    await service.notifyCommunication({
      id: 'comm-2',
      etablissementId: 'etab-1',
      type: 'NOTIFICATION',
      titre: 'Absence',
      contenu: 'Justificatif demandé',
      destinataireId: 'eleve-1',
      publiePar: 'dir-1',
    });

    expect(prisma.utilisateur.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'eleve-1', etablissementId: 'etab-1' },
      }),
    );
  });

  it('cible tout l’établissement sauf l’auteur pour une annonce', async () => {
    await service.notifyCommunication({
      id: 'comm-1',
      etablissementId: 'etab-1',
      type: 'ANNONCE',
      titre: 'Rentrée',
      contenu: 'Bienvenue',
      publiePar: 'dir-1',
    });

    expect(prisma.utilisateur.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          etablissementId: 'etab-1',
          id: { not: 'dir-1' },
        },
      }),
    );
    expect(gateway.emitNotification).toHaveBeenCalledWith(
      'eleve-1',
      expect.objectContaining({ type: 'ANNONCE', lien: '/annonces' }),
    );
  });

  it('ne fait pas échouer la publication si la notification échoue', async () => {
    prisma.utilisateur.findMany.mockRejectedValue(new Error('DB indisponible'));
    await expect(
      service.notifyCommunication({
        id: 'comm-1',
        etablissementId: 'etab-1',
        type: 'ANNONCE',
        titre: 'Rentrée',
        contenu: 'Bienvenue',
        publiePar: 'dir-1',
      }),
    ).resolves.toBeUndefined();
  });
});
