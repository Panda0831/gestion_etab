import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { RoleUtilisateur } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionService } from '../discussion/discussion.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';

@Injectable()
export class DiscussionMembreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discussionService: DiscussionService,
    private readonly gateway: MessagerieGateway,
  ) {}

  private isManager(user: JwtPayload) {
    return (
      user.role === RoleUtilisateur.DIRECTEUR ||
      user.role === RoleUtilisateur.SECRETAIRE ||
      user.role === RoleUtilisateur.PROFESSEUR
    );
  }

  async findByDiscussion(discussionId: string, user: JwtPayload) {
    await this.discussionService.assertAccessible(discussionId, user);
    return this.prisma.discussionMembre.findMany({
      where: { discussionId },
      include: {
        utilisateur: {
          select: { id: true, nom: true, prenom: true, role: true },
        },
      },
      orderBy: { dateJoin: 'asc' },
    });
  }

  async add(
    discussionId: string,
    utilisateurId: string,
    user: JwtPayload,
  ) {
    if (!this.isManager(user)) {
      throw new ForbiddenException(
        'Seuls la direction, le secrétariat et les professeurs peuvent ajouter un membre',
      );
    }
    await this.discussionService.assertAccessible(discussionId, user);

    const utilisateur = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, etablissementId: user.etablissementId },
      select: { id: true },
    });
    if (!utilisateur) {
      throw new BadRequestException(
        'Le membre doit appartenir à cet établissement',
      );
    }

    const membre = await this.prisma.discussionMembre.upsert({
      where: {
        discussionId_utilisateurId: { discussionId, utilisateurId },
      },
      create: { discussionId, utilisateurId },
      update: {},
      include: {
        utilisateur: {
          select: { id: true, nom: true, prenom: true, role: true },
        },
      },
    });
    this.gateway.emitMembersChanged(discussionId, [utilisateurId]);
    return membre;
  }

  async remove(
    discussionId: string,
    utilisateurId: string,
    user: JwtPayload,
  ) {
    if (utilisateurId !== user.sub && !this.isManager(user)) {
      throw new ForbiddenException(
        'Vous ne pouvez quitter votre propre discussion',
      );
    }
    await this.discussionService.assertAccessible(discussionId, user);
    const result = await this.prisma.discussionMembre.deleteMany({
      where: { discussionId, utilisateurId },
    });
    this.gateway.emitMembersChanged(discussionId, [utilisateurId]);
    return result;
  }
}
