import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur, TypeDiscussion } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';
import { CreateDiscussionDto } from './dto/create-discussion.dto';
import { UpdateDiscussionDto } from './dto/update-discussion.dto';

const USER_SELECT = {
  id: true,
  nom: true,
  prenom: true,
  role: true,
} satisfies Prisma.UtilisateurSelect;

const DISCUSSION_INCLUDE = {
  etablissement: { select: { id: true, nom: true } },
  membres: {
    include: { utilisateur: { select: USER_SELECT } },
    orderBy: { dateJoin: 'asc' },
  },
  messages: {
    include: { expediteur: { select: USER_SELECT } },
    orderBy: { dateEnvoi: 'asc' },
  },
} satisfies Prisma.DiscussionInclude;

export interface DiscussionFilters {
  type?: TypeDiscussion;
}

@Injectable()
export class DiscussionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: MessagerieGateway,
  ) {}

  private assertCreateRole(user: JwtPayload) {
    if (
      user.role !== RoleUtilisateur.DIRECTEUR &&
      user.role !== RoleUtilisateur.SECRETAIRE &&
      user.role !== RoleUtilisateur.PROFESSEUR
    ) {
      throw new ForbiddenException(
        'Seuls la direction, le secrétariat et les professeurs peuvent créer une discussion',
      );
    }
  }

  private assertManageRole(user: JwtPayload) {
    if (
      user.role !== RoleUtilisateur.DIRECTEUR &&
      user.role !== RoleUtilisateur.SECRETAIRE &&
      user.role !== RoleUtilisateur.PROFESSEUR
    ) {
      throw new ForbiddenException(
        'Seuls la direction, le secrétariat et les professeurs peuvent gérer une discussion',
      );
    }
  }

  private assertDeleteRole(user: JwtPayload) {
    if (
      user.role !== RoleUtilisateur.DIRECTEUR &&
      user.role !== RoleUtilisateur.SECRETAIRE
    ) {
      throw new ForbiddenException(
        'Seuls la direction et le secrétariat peuvent supprimer une discussion',
      );
    }
  }

  /** Une discussion est lisible si elle appartient à l'établissement et est GENERAL ou a pour membre l'utilisateur. */
  scopeWhere(user: JwtPayload): Prisma.DiscussionWhereInput {
    return {
      etablissementId: user.etablissementId,
      OR: [
        { type: TypeDiscussion.GENERAL },
        { membres: { some: { utilisateurId: user.sub } } },
      ],
    };
  }

  async assertAccessible(id: string, user: JwtPayload) {
    const item = await this.prisma.discussion.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: DISCUSSION_INCLUDE,
    });
    if (!item) {
      throw new NotFoundException(`Discussion avec ID ${id} non trouvée`);
    }
    return item;
  }

  private async resolveReferenceMembers(
    dto: CreateDiscussionDto,
    user: JwtPayload,
  ): Promise<string[]> {
    if (dto.type === TypeDiscussion.GENERAL) {
      if (dto.referenceId) {
        throw new BadRequestException(
          'Une discussion GENERAL ne peut pas être rattachée à une référence',
        );
      }
      return [];
    }

    if (!dto.referenceId) {
      throw new BadRequestException(
        'Une discussion de type CLASSE, CLUB ou EVENEMENT exige une référence',
      );
    }

    if (dto.type === TypeDiscussion.CLASSE) {
      const classe = await this.prisma.classe.findFirst({
        where: {
          id: dto.referenceId,
          niveau: { etablissementId: user.etablissementId },
        },
      });
      if (!classe) {
        throw new BadRequestException('Classe introuvable dans cet établissement');
      }
      const eleves = await this.prisma.eleve.findMany({
        where: {
          classeId: dto.referenceId,
          statutInscription: 'INSCRIT',
        },
        select: {
          utilisateurId: true,
          parent: { select: { utilisateurId: true } },
        },
      });
      return eleves.flatMap((e) =>
        [e.utilisateurId, e.parent?.utilisateurId].filter(
          (id): id is string => Boolean(id),
        ),
      );
    }

    const club = await this.prisma.clubEvenement.findFirst({
      where: {
        id: dto.referenceId,
        etablissementId: user.etablissementId,
        type: dto.type === TypeDiscussion.CLUB ? 'CLUB' : 'EVENEMENT',
      },
      include: {
        membres: { select: { utilisateurId: true } },
        organisateurs: { select: { utilisateurId: true } },
      },
    });
    if (!club) {
      throw new BadRequestException(
        'Club ou événement introuvable dans cet établissement',
      );
    }
    return [
      ...club.membres.map((m) => m.utilisateurId),
      ...club.organisateurs.map((o) => o.utilisateurId),
    ];
  }

  async create(dto: CreateDiscussionDto, user: JwtPayload) {
    this.assertCreateRole(user);

    // Une discussion de club ou d'événement est créée automatiquement : évite les doublons.
    if (
      dto.type === TypeDiscussion.CLUB ||
      dto.type === TypeDiscussion.EVENEMENT
    ) {
      const existante = await this.prisma.discussion.findFirst({
        where: {
          etablissementId: user.etablissementId,
          type: dto.type,
          referenceId: dto.referenceId,
        },
        select: { id: true },
      });
      if (existante) {
        throw new ConflictException(
          'Une discussion existe déjà pour ce club ou cet événement',
        );
      }
    }

    const referenceMembers = await this.resolveReferenceMembers(dto, user);
    const extraIds = (dto.membreIds ?? []).filter(Boolean);
    if (extraIds.length) {
      const found = await this.prisma.utilisateur.findMany({
        where: { id: { in: extraIds }, etablissementId: user.etablissementId },
        select: { id: true },
      });
      if (found.length !== new Set(extraIds).size) {
        throw new BadRequestException(
          'Tous les membres ajoutés doivent appartenir à cet établissement',
        );
      }
    }

    const memberIds = [
      ...new Set([user.sub, ...referenceMembers, ...extraIds]),
    ];

    const discussion = await this.prisma.discussion.create({
      data: {
        etablissementId: user.etablissementId,
        nom: dto.nom,
        type: dto.type,
        referenceId: dto.referenceId,
        membres: { create: memberIds.map((utilisateurId) => ({ utilisateurId })) },
      },
      include: DISCUSSION_INCLUDE,
    });
    this.gateway.emitDiscussionCreated(discussion);
    this.gateway.emitMembersChanged(
      discussion.id,
      memberIds.filter((id) => id !== user.sub),
    );
    return discussion;
  }

  findAll(user: JwtPayload, filters: DiscussionFilters = {}) {
    return this.prisma.discussion.findMany({
      where: {
        ...this.scopeWhere(user),
        ...(filters.type ? { type: filters.type } : {}),
      },
      include: {
        etablissement: { select: { id: true, nom: true } },
        membres: {
          include: { utilisateur: { select: USER_SELECT } },
        },
        messages: {
          include: { expediteur: { select: USER_SELECT } },
          orderBy: { dateEnvoi: 'desc' },
          take: 1,
        },
        _count: { select: { messages: true, membres: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  findOne(id: string, user: JwtPayload) {
    return this.assertAccessible(id, user);
  }

  async update(id: string, dto: UpdateDiscussionDto, user: JwtPayload) {
    this.assertManageRole(user);
    await this.assertAccessible(id, user);
    if (!dto.nom) {
      throw new BadRequestException('Seul le nom d’une discussion peut être modifié');
    }
    const discussion = await this.prisma.discussion.update({
      where: { id },
      data: { nom: dto.nom },
      include: DISCUSSION_INCLUDE,
    });
    this.gateway.emitDiscussionUpdated(id, discussion.etablissementId);
    return discussion;
  }

  async remove(id: string, user: JwtPayload) {
    this.assertDeleteRole(user);
    const item = await this.assertAccessible(id, user);
    const deleted = await this.prisma.discussion.delete({ where: { id } });
    this.gateway.emitDiscussionDeleted(id, item.etablissementId);
    return deleted;
  }
}
