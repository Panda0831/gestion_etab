import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionService } from '../discussion/discussion.service';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';

const MESSAGE_INCLUDE = {
  expediteur: {
    select: { id: true, nom: true, prenom: true, role: true },
  },
  discussion: { select: { id: true, nom: true, type: true } },
} satisfies Prisma.MessageInclude;

@Injectable()
export class MessageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discussionService: DiscussionService,
  ) {}

  async create(dto: CreateMessageDto, user: JwtPayload) {
    await this.discussionService.assertAccessible(dto.discussionId, user);
    return this.prisma.message.create({
      data: {
        discussionId: dto.discussionId,
        expediteurId: user.sub,
        contenu: dto.contenu,
      },
      include: MESSAGE_INCLUDE,
    });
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
    return this.prisma.message.update({
      where: { id },
      data: { contenu: dto.contenu },
      include: MESSAGE_INCLUDE,
    });
  }

  async remove(id: string, user: JwtPayload) {
    const item = await this.findOne(id, user);
    this.assertCanEdit(item, user);
    return this.prisma.message.delete({ where: { id } });
  }
}
