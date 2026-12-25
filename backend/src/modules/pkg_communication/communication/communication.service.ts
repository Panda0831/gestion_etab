import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  RoleUtilisateur,
  TypeCommunication,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { NotificationService } from '../notifications/notification.service';
import { CreateCommunicationDto } from './dto/create-communication.dto';
import { UpdateCommunicationDto } from './dto/update-communication.dto';

const COMMUNICATION_INCLUDE = {
  etablissement: { select: { id: true, nom: true } },
  auteur: { select: { id: true, nom: true, prenom: true } },
  destinataire: { select: { id: true, nom: true, prenom: true } },
} satisfies Prisma.CommunicationInclude;

export interface CommunicationFilters {
  type?: TypeCommunication;
  unreadOnly?: boolean;
}

@Injectable()
export class CommunicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  private isPublisher(user: JwtPayload) {
    return (
      user.role === RoleUtilisateur.DIRECTEUR ||
      user.role === RoleUtilisateur.SECRETAIRE
    );
  }

  private assertPublishRole(user: JwtPayload) {
    if (!this.isPublisher(user)) {
      throw new ForbiddenException(
        'Seul le directeur ou le secrétariat peut publier une annonce',
      );
    }
  }

  private visibilityWhere(user: JwtPayload): Prisma.CommunicationWhereInput {
    return this.isPublisher(user)
      ? {}
      : {
          OR: [{ visiblePublic: true }, { destinataireId: user.sub }],
        };
  }

  async create(dto: CreateCommunicationDto, user: JwtPayload) {
    this.assertPublishRole(user);

    if (dto.type === TypeCommunication.NOTIFICATION && !dto.destinataireId) {
      throw new BadRequestException(
        'Une notification privée doit avoir un destinataire',
      );
    }
    if (dto.type === TypeCommunication.ANNONCE && dto.destinataireId) {
      throw new BadRequestException(
        'Une annonce ne peut pas être ciblée ; utilisez une notification',
      );
    }

    if (dto.destinataireId) {
      const destinataire = await this.prisma.utilisateur.findFirst({
        where: {
          id: dto.destinataireId,
          etablissementId: user.etablissementId,
        },
      });
      if (!destinataire) {
        throw new BadRequestException(
          'Le destinataire doit appartenir à cet établissement',
        );
      }
    }

    const communication = await this.prisma.communication.create({
      data: {
        etablissementId: user.etablissementId,
        type: dto.type,
        sousType: dto.sousType,
        titre: dto.titre,
        contenu: dto.contenu,
        visiblePublic:
          dto.type === TypeCommunication.ANNONCE
            ? (dto.visiblePublic ?? true)
            : false,
        destinataireId: dto.destinataireId,
        publiePar: user.sub,
      },
      include: COMMUNICATION_INCLUDE,
    });
    await this.notificationService.notifyCommunication(communication);
    return communication;
  }

  findAll(user: JwtPayload, filters: CommunicationFilters = {}) {
    return this.prisma.communication.findMany({
      where: {
        etablissementId: user.etablissementId,
        ...this.visibilityWhere(user),
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.unreadOnly
          ? { destinataireId: user.sub, lu: false }
          : {}),
      },
      include: COMMUNICATION_INCLUDE,
      orderBy: { datePublication: 'desc' },
    });
  }

  findNotifications(user: JwtPayload) {
    return this.prisma.communication.findMany({
      where: {
        etablissementId: user.etablissementId,
        destinataireId: user.sub,
      },
      include: COMMUNICATION_INCLUDE,
      orderBy: { datePublication: 'desc' },
    });
  }

  /** Utilisateurs de l'établissement du token, pour cibler une notification. */
  async findDestinataires(user: JwtPayload) {
    this.assertPublishRole(user);
    return this.prisma.utilisateur.findMany({
      where: { etablissementId: user.etablissementId },
      select: {
        id: true,
        nom: true,
        prenom: true,
        role: true,
        email: true,
      },
      orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
    });
  }

  private async findScoped(id: string, user: JwtPayload) {
    const item = await this.prisma.communication.findFirst({
      where: {
        id,
        etablissementId: user.etablissementId,
        ...this.visibilityWhere(user),
      },
      include: COMMUNICATION_INCLUDE,
    });
    if (!item) {
      throw new NotFoundException(`Communication avec ID ${id} non trouvée`);
    }
    return item;
  }

  async markAsRead(id: string, user: JwtPayload) {
    const item = await this.prisma.communication.findFirst({
      where: {
        id,
        etablissementId: user.etablissementId,
        destinataireId: user.sub,
      },
    });
    if (!item) {
      throw new NotFoundException(`Notification avec ID ${id} non trouvée`);
    }
    return this.prisma.communication.update({
      where: { id },
      data: { lu: true },
      include: COMMUNICATION_INCLUDE,
    });
  }

  async findOne(id: string, user: JwtPayload) {
    return this.findScoped(id, user);
  }

  async update(id: string, dto: UpdateCommunicationDto, user: JwtPayload) {
    this.assertPublishRole(user);
    await this.findScoped(id, user);
    return this.prisma.communication.update({
      where: { id },
      data: dto as any,
      include: COMMUNICATION_INCLUDE,
    });
  }

  async remove(id: string, user: JwtPayload) {
    this.assertPublishRole(user);
    await this.findScoped(id, user);
    return this.prisma.communication.delete({ where: { id } });
  }
}
