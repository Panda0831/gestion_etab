import { Injectable } from '@nestjs/common';
import { Prisma, TypeActivite, TypeDiscussion } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';

export interface DiscussionClubParams {
  /** Client de transaction pour créer la discussion atomiquement avec le club. */
  tx?: Prisma.TransactionClient;
  clubEvenementId: string;
  etablissementId: string;
  nom: string;
  type: TypeActivite;
  utilisateurIds: string[];
}

type DiscussionRef = {
  id: string;
  etablissementId: string;
  nom: string;
  type: string;
};

const DISCUSSION_REF_SELECT = {
  id: true,
  etablissementId: true,
  nom: true,
  type: true,
} satisfies Prisma.DiscussionSelect;

const TYPES_REFERENCE = [TypeDiscussion.CLUB, TypeDiscussion.EVENEMENT];

/** Synchronise les discussions de groupe rattachées aux clubs et événements. */
@Injectable()
export class DiscussionSynchronisationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: MessagerieGateway,
  ) {}

  /** Crée la discussion de groupe d'un club ou d'un événement avec ses participants initiaux. */
  async creerPourClubEvenement(
    params: DiscussionClubParams,
  ): Promise<DiscussionRef> {
    const db = params.tx ?? this.prisma;
    const memberIds = [...new Set(params.utilisateurIds.filter(Boolean))];
    const discussion = await db.discussion.create({
      data: {
        etablissementId: params.etablissementId,
        nom: params.nom,
        type:
          params.type === TypeActivite.CLUB
            ? TypeDiscussion.CLUB
            : TypeDiscussion.EVENEMENT,
        referenceId: params.clubEvenementId,
        membres: {
          create: memberIds.map((utilisateurId) => ({ utilisateurId })),
        },
      },
      select: DISCUSSION_REF_SELECT,
    });
    if (!params.tx) {
      this.notifierCreation(discussion, memberIds);
    }
    return discussion;
  }

  /** Émet les événements temps réel après validation de la transaction de création. */
  notifierCreation(discussion: DiscussionRef, utilisateurIds: string[]) {
    this.gateway.emitDiscussionCreated(discussion);
    this.gateway.emitMembersChanged(discussion.id, utilisateurIds);
  }

  /** Aligne les membres de la discussion sur les membres, organisateurs et responsable du club. */
  async synchroniserMembres(
    clubEvenementId: string,
    etablissementId: string,
  ) {
    const club = await this.prisma.clubEvenement.findFirst({
      where: { id: clubEvenementId, etablissementId },
      select: {
        id: true,
        type: true,
        responsableId: true,
        membres: { select: { utilisateurId: true } },
        organisateurs: { select: { utilisateurId: true } },
      },
    });
    if (!club) return;

    const discussion = await this.prisma.discussion.findFirst({
      where: {
        etablissementId,
        referenceId: clubEvenementId,
        type:
          club.type === TypeActivite.CLUB
            ? TypeDiscussion.CLUB
            : TypeDiscussion.EVENEMENT,
      },
      select: DISCUSSION_REF_SELECT,
    });
    if (!discussion) return;

    const attendus = [
      ...new Set(
        [
          club.responsableId,
          ...club.membres.map((m) => m.utilisateurId),
          ...club.organisateurs.map((o) => o.utilisateurId),
        ].filter((id): id is string => Boolean(id)),
      ),
    ];
    const actuels = await this.prisma.discussionMembre.findMany({
      where: { discussionId: discussion.id },
      select: { utilisateurId: true },
    });
    const presents = new Set(actuels.map((m) => m.utilisateurId));
    const aAjouter = attendus.filter((id) => !presents.has(id));
    const aRetirer = [...presents].filter((id) => !attendus.includes(id));

    if (aAjouter.length) {
      await this.prisma.discussionMembre.createMany({
        data: aAjouter.map((utilisateurId) => ({
          discussionId: discussion.id,
          utilisateurId,
        })),
        skipDuplicates: true,
      });
    }
    if (aRetirer.length) {
      await this.prisma.discussionMembre.deleteMany({
        where: {
          discussionId: discussion.id,
          utilisateurId: { in: aRetirer },
        },
      });
    }
    if (aAjouter.length || aRetirer.length) {
      // Les nouveaux membres doivent rejoindre le salon temps réel.
      if (aAjouter.length) {
        this.gateway.emitDiscussionCreated(discussion);
      }
      this.gateway.emitMembersChanged(discussion.id, [
        ...aAjouter,
        ...aRetirer,
      ]);
    }
  }

  async synchroniserNom(
    clubEvenementId: string,
    etablissementId: string,
    nom: string,
  ) {
    const discussions = await this.prisma.discussion.findMany({
      where: {
        etablissementId,
        referenceId: clubEvenementId,
        type: { in: TYPES_REFERENCE },
      },
      select: { id: true, nom: true },
    });
    await Promise.all(
      discussions
        .filter((d) => d.nom !== nom)
        .map(async (d) => {
          await this.prisma.discussion.update({
            where: { id: d.id },
            data: { nom },
          });
          this.gateway.emitDiscussionUpdated(d.id, etablissementId);
        }),
    );
  }

  async supprimerPourClubEvenement(
    clubEvenementId: string,
    etablissementId: string,
  ) {
    const discussions = await this.prisma.discussion.findMany({
      where: {
        etablissementId,
        referenceId: clubEvenementId,
        type: { in: TYPES_REFERENCE },
      },
      select: { id: true },
    });
    if (!discussions.length) return;
    const ids = discussions.map((d) => d.id);
    await this.prisma.discussion.deleteMany({ where: { id: { in: ids } } });
    ids.forEach((id) =>
      this.gateway.emitDiscussionDeleted(id, etablissementId),
    );
  }
}
