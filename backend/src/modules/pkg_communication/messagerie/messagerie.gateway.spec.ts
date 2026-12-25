import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { MessagerieGateway } from './messagerie.gateway';

const user: JwtPayload = {
  sub: 'eleve-1',
  email: 'eleve@example.com',
  role: 'ELEVE',
  etablissementId: 'etab-1',
};

const makeServer = () => {
  let middleware: any;
  const to = jest.fn().mockReturnValue({ emit: jest.fn() });
  return {
    server: {
      use: jest.fn((fn) => {
        middleware = fn;
      }),
      adapter: jest.fn(),
      to,
    },
    getMiddleware: () => middleware,
  };
};

describe('MessagerieGateway', () => {
  let gateway: MessagerieGateway;
  let prisma: any;
  let jwtService: { verifyAsync: jest.Mock };
  let config: { get: jest.Mock };

  beforeEach(async () => {
    prisma = {
      discussion: {
        findMany: jest.fn().mockResolvedValue([{ id: 'disc-1' }]),
        findFirst: jest.fn().mockResolvedValue({ id: 'disc-1' }),
      },
    };
    jwtService = { verifyAsync: jest.fn().mockResolvedValue(user) };
    config = { get: jest.fn().mockReturnValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessagerieGateway,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();

    gateway = module.get<MessagerieGateway>(MessagerieGateway);
  });

  it('authentifie le handshake par JWT et rejette les tokens absents', async () => {
    const { server, getMiddleware } = makeServer();
    await gateway.afterInit(server as any);
    const middleware = getMiddleware();

    const nextMissing = jest.fn();
    middleware({ handshake: { auth: {}, headers: {} } }, nextMissing);
    expect(nextMissing).toHaveBeenCalledWith(new Error('Unauthorized'));

    const socket: any = {
      handshake: { auth: { token: 'jwt-token' }, headers: {} },
      data: {},
    };
    const nextOk = jest.fn();
    middleware(socket, nextOk);
    await Promise.resolve();
    expect(jwtService.verifyAsync).toHaveBeenCalledWith('jwt-token');
    expect(socket.data.user).toEqual(user);
    expect(nextOk).toHaveBeenCalledWith();
  });

  it('rejoint les salons établissement, personnel et discussions accessibles', async () => {
    const client: any = { data: { user }, join: jest.fn().mockResolvedValue(undefined) };
    await gateway.handleConnection(client);

    expect(client.join).toHaveBeenCalledWith('etab:etab-1');
    expect(client.join).toHaveBeenCalledWith('user:eleve-1');
    expect(client.join).toHaveBeenCalledWith('discussion:disc-1');
    expect(prisma.discussion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ etablissementId: 'etab-1' }),
      }),
    );
  });

  it('vérifie l’accès avant de rejoindre un salon de discussion', async () => {
    const client: any = { data: { user }, join: jest.fn().mockResolvedValue(undefined) };
    expect(await gateway.joinDiscussion(client, 'disc-1')).toBe(true);
    expect(client.join).toHaveBeenCalledWith('discussion:disc-1');

    prisma.discussion.findFirst.mockResolvedValue(null);
    expect(await gateway.joinDiscussion(client, 'disc-2')).toBe(false);
  });

  it('émet les nouveaux messages dans le salon de la discussion', () => {
    const { server } = makeServer();
    gateway.server = server as any;

    gateway.emitMessageCreated({ discussionId: 'disc-1' });
    expect(server.to).toHaveBeenCalledWith('discussion:disc-1');
    expect((server.to as jest.Mock).mock.results[0].value.emit).toHaveBeenCalledWith(
      'message:created',
      { discussionId: 'disc-1' },
    );
  });

  it('suit les connexions et émet les notifications privées', async () => {
    const client: any = {
      data: { user },
      join: jest.fn().mockResolvedValue(undefined),
    };
    expect(gateway.estConnecte('eleve-1')).toBe(false);
    await gateway.handleConnection(client);
    expect(gateway.estConnecte('eleve-1')).toBe(true);

    const { server } = makeServer();
    gateway.server = server as any;
    gateway.emitNotification('eleve-1', { titre: 'Nouveau message' });
    expect(server.to).toHaveBeenCalledWith('user:eleve-1');

    gateway.handleDisconnect(client);
    expect(gateway.estConnecte('eleve-1')).toBe(false);
  });

  it('émet la création de discussion à l’établissement', () => {
    const { server } = makeServer();
    gateway.server = server as any;

    gateway.emitDiscussionCreated({
      id: 'disc-1',
      etablissementId: 'etab-1',
      nom: 'Général',
      type: 'GENERAL',
    });
    expect(server.to).toHaveBeenCalledWith('etab:etab-1');
  });
});
