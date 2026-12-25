import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur } from '@prisma/client';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { PrismaService } from '../../../prisma/prisma.service';
import { MinioService } from '../../../storage/minio.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionService } from '../discussion/discussion.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';
import { NotificationService } from '../notifications/notification.service';
import { CreateMessageAvecFichierDto } from './dto/create-message-avec-fichier.dto';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';

export const TAILLE_MAX_PIECE_JOINTE = 10 * 1024 * 1024;

const TYPES_ATTACHMENT_ACCEPTES = [
  'image/',
  'application/pdf',
  'text/',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.',
  'application/vnd.oasis.opendocument.',
  'application/zip',
  'application/x-zip-compressed',
];

const MESSAGE_INCLUDE = {
  expediteur: {
    select: { id: true, nom: true, prenom: true, role: true },
  },
  discussion: { select: { id: true, nom: true, type: true } },
} satisfies Prisma.MessageInclude;

@Injectable()
export class MessageService {
  private readonly logger = new Logger(MessageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly discussionService: DiscussionService,
    private readonly gateway: MessagerieGateway,
    private readonly minio: MinioService,
    private readonly notificationService: NotificationService,
  ) {}

  async create(dto: CreateMessageDto, user: JwtPayload) {
    await this.discussionService.assertAccessible(dto.discussionId, user);
    const message = await this.prisma.message.create({
      data: {
        discussionId: dto.discussionId,
        expediteurId: user.sub,
        contenu: dto.contenu,
      },
      include: MESSAGE_INCLUDE,
    });
    this.gateway.emitMessageCreated(message);
    await this.notificationService.notifyNewMessage(message);
    return message;
  }

  async createWithFile(
    dto: CreateMessageAvecFichierDto,
    file: Express.Multer.File,
    user: JwtPayload,
  ) {
    await this.discussionService.assertAccessible(dto.discussionId, user);
    if (!file?.buffer || file.size === 0) {
      throw new BadRequestException('Aucun fichier reçu');
    }
    if (file.size > TAILLE_MAX_PIECE_JOINTE) {
      throw new BadRequestException('Le fichier dépasse la limite de 10 Mo');
    }
    const typeAllowed = TYPES_ATTACHMENT_ACCEPTES.some((type) =>
      file.mimetype.startsWith(type),
    );
    if (!typeAllowed) {
      throw new BadRequestException(`Format non supporté : ${file.mimetype}`);
    }

    const nom = Buffer.from(file.originalname, 'latin1')
      .toString('utf8')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);
    const extension = extname(nom).toLowerCase().slice(0, 10);
    const key = `messagerie/${user.etablissementId}/${dto.discussionId}/${randomUUID()}-${nom || `piece${extension}`}`;
    const url = await this.minio.upload(key, file);

    let message;
    try {
      message = await this.prisma.message.create({
        data: {
          discussionId: dto.discussionId,
          expediteurId: user.sub,
          contenu: dto.contenu?.trim() ?? '',
          fichierJoint: url,
        },
        include: MESSAGE_INCLUDE,
      });
    } catch (err) {
      await this.minio.deleteByUrl(url).catch(() => {});
      throw err;
    }
    this.gateway.emitMessageCreated(message);
    await this.notificationService.notifyNewMessage(message);
    return message;
  }

  async findByDiscussion(discussionId: string, user: JwtPayload) {
    await this.discussionService.assertAccessible(discussionId, user);
    return this.prisma.message.findMany({
      where: { discussionId },
      include: MESSAGE_INCLUDE,
      orderBy: { dateEnvoi: 'asc' },
    });
  }

  async findAll(user: JwtPayload) {
    return this.prisma.message.findMany({
      where: { discussion: this.discussionService.scopeWhere(user) },
      include: MESSAGE_INCLUDE,
      orderBy: { dateEnvoi: 'desc' },
      take: 100,
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.message.findFirst({
      where: { id, discussion: this.discussionService.scopeWhere(user) },
      include: MESSAGE_INCLUDE,
    });
    if (!item) {
      throw new NotFoundException(`Message avec ID ${id} non trouvé`);
    }
    return item;
  }

  private assertCanEdit(item: { expediteurId: string }, user: JwtPayload) {
    const isAdmin =
      user.role === RoleUtilisateur.DIRECTEUR ||
      user.role === RoleUtilisateur.SECRETAIRE;
    if (item.expediteurId !== user.sub && !isAdmin) {
      throw new ForbiddenException(
        'Seul l’auteur ou l’administration peut modifier ce message',
      );
    }
  }

  async update(id: string, dto: UpdateMessageDto, user: JwtPayload) {
    const item = await this.findOne(id, user);
    this.assertCanEdit(item, user);
    const message = await this.prisma.message.update({
      where: { id },
      data: { contenu: dto.contenu },
      include: MESSAGE_INCLUDE,
    });
    this.gateway.emitMessageUpdated(message);
    return message;
  }

  async remove(id: string, user: JwtPayload) {
    const item = await this.findOne(id, user);
    this.assertCanEdit(item, user);
    const deleted = await this.prisma.message.delete({ where: { id } });
    if (item.fichierJoint) {
      await this.minio.deleteByUrl(item.fichierJoint).catch((err) => {
        this.logger.warn(`Suppression MinIO impossible : ${err?.message}`);
      });
    }
    this.gateway.emitMessageDeleted({
      id,
      discussionId: item.discussionId,
    });
    return deleted;
  }
}
