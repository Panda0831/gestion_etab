import 'dotenv/config';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { buildCorsOptions } from '../../../common/security/cors-options';

type AuthSocket = Socket & { data: { user?: JwtPayload } };

@WebSocketGateway({
  namespace: '/messagerie',
  cors: buildCorsOptions(),
})
@Injectable()
export class MessagerieGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  @WebSocketServer()
  server?: Server;

  private readonly logger = new Logger(MessagerieGateway.name);
  private readonly redisClients: Redis[] = [];
  private readonly connexionsParUtilisateur = new Map<string, number>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async afterInit(server: Server) {
    server.use((socket, next) => {
      const authToken = socket.handshake.auth?.token;
      const header = socket.handshake.headers.authorization;
      const bearer = header?.startsWith('Bearer ')
        ? header.slice(7)
        : undefined;
      const token = authToken ?? bearer;
      if (!token) {
        return next(new Error('Unauthorized'));
      }
      this.jwtService
        .verifyAsync<JwtPayload>(token)
        .then((payload) => {
          (socket as AuthSocket).data.user = payload;
          next();
        })
        .catch(() => next(new Error('Unauthorized')));
    });

    await this.setupRedisAdapter(server);
  }

  private async setupRedisAdapter(server: Server) {
    const host = this.config.get<string>('REDIS_HOST');
    if (!host) return;

    const port = Number(this.config.get<string>('REDIS_PORT') ?? 6379);
    const password = this.config.get<string>('REDIS_PASSWORD');
    const url = `redis://${password ? `:${encodeURIComponent(password)}@` : ''}${host}:${port}`;

    try {
      const pub = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: null,
      });
      const sub = pub.duplicate();
      await Promise.all([pub.connect(), sub.connect()]);
      this.redisClients.push(pub, sub);
      server.adapter(createAdapter(pub as any, sub as any));
      this.logger.log('Adaptateur Redis activé pour Socket.io');
    } catch (err) {
      this.redisClients.forEach((client) => client.disconnect());
      this.redisClients.length = 0;
      this.logger.warn(
        `Redis indisponible, adapter local utilisé : ${(err as Error).message}`,
      );
    }
  }

  async handleConnection(client: AuthSocket) {
    const user = client.data.user;
    if (!user) {
      client.disconnect(true);
      return;
    }

    await client.join(`etab:${user.etablissementId}`);
    await client.join(`user:${user.sub}`);

    const discussions = await this.prisma.discussion.findMany({
      where: {
        etablissementId: user.etablissementId,
        OR: [
          { type: 'GENERAL' },
          { membres: { some: { utilisateurId: user.sub } } },
        ],
      },
      select: { id: true },
    });
    await Promise.all(
      discussions.map((d) => client.join(`discussion:${d.id}`)),
    );
    this.connexionsParUtilisateur.set(
      user.sub,
      (this.connexionsParUtilisateur.get(user.sub) ?? 0) + 1,
    );
  }

  handleDisconnect(client: AuthSocket) {
    const userId = client.data.user?.sub;
    if (!userId) return;
    const count = (this.connexionsParUtilisateur.get(userId) ?? 1) - 1;
    if (count > 0) {
      this.connexionsParUtilisateur.set(userId, count);
    } else {
      this.connexionsParUtilisateur.delete(userId);
    }
  }

  estConnecte(utilisateurId: string): boolean {
    return (this.connexionsParUtilisateur.get(utilisateurId) ?? 0) > 0;
  }

  emitNotification(utilisateurId: string, payload: object) {
    this.server?.to(`user:${utilisateurId}`).emit('notification:new', payload);
  }

  onModuleDestroy() {
    this.redisClients.forEach((client) => client.disconnect());
    this.redisClients.length = 0;
  }

  @SubscribeMessage('join-discussion')
  async joinDiscussion(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() discussionId: string,
  ) {
    const user = client.data.user;
    if (!user || typeof discussionId !== 'string') return false;
    const found = await this.prisma.discussion.findFirst({
      where: {
        id: discussionId,
        etablissementId: user.etablissementId,
        OR: [
          { type: 'GENERAL' },
          { membres: { some: { utilisateurId: user.sub } } },
        ],
      },
      select: { id: true },
    });
    if (!found) return false;
    await client.join(`discussion:${discussionId}`);
    return true;
  }

  emitMessageCreated(message: { discussionId: string }) {
    this.server
      ?.to(`discussion:${message.discussionId}`)
      .emit('message:created', message);
  }

  emitMessageUpdated(message: { id: string; discussionId: string }) {
    this.server
      ?.to(`discussion:${message.discussionId}`)
      .emit('message:updated', message);
  }

  emitMessageDeleted(payload: { id: string; discussionId: string }) {
    this.server
      ?.to(`discussion:${payload.discussionId}`)
      .emit('message:deleted', payload);
  }

  emitDiscussionCreated(discussion: {
    id: string;
    etablissementId: string;
    nom: string;
    type: string;
  }) {
    this.server
      ?.to(`etab:${discussion.etablissementId}`)
      .emit('discussion:created', {
        id: discussion.id,
        nom: discussion.nom,
        type: discussion.type,
      });
  }

  emitDiscussionUpdated(discussionId: string, etablissementId?: string) {
    this.server?.to(`discussion:${discussionId}`).emit('discussion:updated', {
      id: discussionId,
    });
    if (etablissementId) {
      this.server
        ?.to(`etab:${etablissementId}`)
        .emit('discussion:updated', { id: discussionId });
    }
  }

  emitDiscussionDeleted(discussionId: string, etablissementId: string) {
    this.server
      ?.to(`etab:${etablissementId}`)
      .emit('discussion:deleted', { id: discussionId });
  }

  emitMembersChanged(discussionId: string, utilisateurIds: string[]) {
    utilisateurIds.forEach((id) => {
      this.server?.to(`user:${id}`).emit('discussion:updated', {
        id: discussionId,
      });
    });
    this.emitDiscussionUpdated(discussionId);
  }
}
