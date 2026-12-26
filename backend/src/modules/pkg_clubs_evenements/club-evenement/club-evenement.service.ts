import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoleMembre, RoleUtilisateur, TypeActivite } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionSynchronisationService } from '../../pkg_communication/discussion/discussion-synchronisation.service';
import { CreateClubEvenementDto } from './dto/create-club-evenement.dto';
import { CreateEvenementDto } from './dto/create-evenement.dto';
import { UpdateClubEvenementDto } from './dto/update-club-evenement.dto';

// Champs utilisateur exposés (jamais le hash du mot de passe)
const userSafe = { select: { id: true, nom: true, prenom: true } };

const include = {
  etablissement: { select: { id: true, nom: true } },
  responsable: userSafe,
  activites: true,
  membres: { include: { utilisateur: userSafe } },
  organisateurs: { include: { utilisateur: userSafe } },
};

@Injectable()
export class ClubEvenementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discussionSync: DiscussionSynchronisationService,
  ) {}

  private estAdministrateur(user: JwtPayload) {
    return (
      user.role === RoleUtilisateur.DIRECTEUR ||
      user.role === RoleUtilisateur.SECRETAIRE
    );
  }

  /** Crée un club avec son responsable (toujours BUREAU) et ses membres initiaux. */
  async create(dto: CreateClubEvenementDto, user: JwtPayload) {
    const admin = this.estAdministrateur(user);
    if (!admin) {
      if (dto.responsableId !== user.sub) {
        throw new ForbiddenException(
          'Seuls la direction et le secrétariat peuvent désigner un autre responsable',
        );
      }
      if (dto.membres?.length) {
        throw new ForbiddenException(
          'Seuls la direction et le secrétariat peuvent ajouter des membres à la création',
        );
      }
      if (dto.statut && dto.statut !== 'EN_PREPARATION') {
        throw new ForbiddenException(
          'La validation d’un club est réservée à la direction et au secrétariat',
        );
      }
    }

    const rolesParUtilisateur = new Map<string, RoleMembre>();
    for (const membre of dto.membres ?? []) {
      rolesParUtilisateur.set(membre.utilisateurId, membre.role);
    }
    rolesParUtilisateur.set(dto.responsableId, RoleMembre.BUREAU);

    const identifiants = [...rolesParUtilisateur.keys()];
    const existants = await this.prisma.utilisateur.count({
      where: {
        id: { in: identifiants },
        etablissementId: user.etablissementId,
      },
    });
    if (existants !== identifiants.length) {
      throw new BadRequestException(
        'Le responsable et les membres doivent appartenir à l’établissement',
      );
    }

    const { club, discussion } = await this.prisma.$transaction(async (tx) => {
      const club = await tx.clubEvenement.create({
        data: {
          etablissementId: user.etablissementId,
          nom: dto.nom.trim(),
          description: dto.description?.trim() || null,
          type: TypeActivite.CLUB,
          statut: dto.statut ?? 'EN_PREPARATION',
          responsableId: dto.responsableId,
        },
      });
      await tx.clubEvenementMembre.createMany({
        data: identifiants.map((utilisateurId) => ({
          clubEvenementId: club.id,
          utilisateurId,
          role: rolesParUtilisateur.get(utilisateurId)!,
        })),
      });
      const discussion = await this.discussionSync.creerPourClubEvenement({
        tx,
        clubEvenementId: club.id,
        etablissementId: user.etablissementId,
        nom: club.nom,
        type: TypeActivite.CLUB,
        utilisateurIds: identifiants,
      });
      const detail = await tx.clubEvenement.findUniqueOrThrow({
        where: { id: club.id },
        include,
      });
      return { club: detail, discussion };
    });
    this.discussionSync.notifierCreation(discussion, identifiants);
    return club;
  }

  /** Crée un événement avec dates, lieu, budget estimé et organisateurs. */
  async createEvenement(dto: CreateEvenementDto, user: JwtPayload) {
    const dateDebut = new Date(dto.dateDebut);
    const dateFin = new Date(dto.dateFin);
    if (Number.isNaN(dateDebut.getTime()) || Number.isNaN(dateFin.getTime())) {
      throw new BadRequestException('Dates de l’événement invalides');
    }
    if (dateFin < dateDebut) {
      throw new BadRequestException(
        'La date de fin doit être postérieure ou égale à la date de début',
      );
    }
    if (dto.budgetEstime !== undefined && dto.budgetEstime < 0) {
      throw new BadRequestException('Le budget estimé ne peut pas être négatif');
    }

    const responsableId = dto.responsableId ?? user.sub;
    const rolesParUtilisateur = new Map<string, string>();
    for (const organisateur of dto.organisateurs ?? []) {
      rolesParUtilisateur.set(
        organisateur.utilisateurId,
        organisateur.role?.trim() || 'ORGANISATEUR',
      );
    }
    rolesParUtilisateur.set(responsableId, 'RESPONSABLE');

    const identifiants = [...rolesParUtilisateur.keys()];
    const existants = await this.prisma.utilisateur.count({
      where: {
        id: { in: identifiants },
        etablissementId: user.etablissementId,
      },
    });
    if (existants !== identifiants.length) {
      throw new BadRequestException(
        'Le responsable et les organisateurs doivent appartenir à l’établissement',
      );
    }

    const { evenement, discussion } = await this.prisma.$transaction(
      async (tx) => {
        const evenement = await tx.clubEvenement.create({
          data: {
            etablissementId: user.etablissementId,
            nom: dto.nom.trim(),
            description: dto.description?.trim() || null,
            type: TypeActivite.EVENEMENT,
            dateDebut,
            dateFin,
            lieu: dto.lieu?.trim() || null,
            budgetEstime: dto.budgetEstime,
            statut: dto.statut ?? 'EN_PREPARATION',
            responsableId,
          },
        });
        await tx.clubEvenementOrganisateur.createMany({
          data: identifiants.map((utilisateurId) => ({
            clubEvenementId: evenement.id,
            utilisateurId,
            role: rolesParUtilisateur.get(utilisateurId)!,
          })),
        });
        const discussion = await this.discussionSync.creerPourClubEvenement({
          tx,
          clubEvenementId: evenement.id,
          etablissementId: user.etablissementId,
          nom: evenement.nom,
          type: TypeActivite.EVENEMENT,
          utilisateurIds: identifiants,
        });
        const detail = await tx.clubEvenement.findUniqueOrThrow({
          where: { id: evenement.id },
          include,
        });
        return { evenement: detail, discussion };
      },
    );
    this.discussionSync.notifierCreation(discussion, identifiants);
    return evenement;
  }

  findAll(user: JwtPayload, type?: 'CLUB' | 'EVENEMENT') {
    return this.prisma.clubEvenement.findMany({
      where: {
        etablissementId: user.etablissementId,
        ...(type && { type }),
      },
      include,
    });
  }

  async findOne(id: string, etablissementId: string) {
    const item = await this.prisma.clubEvenement.findFirst({
      where: { id, etablissementId },
      include,
    });
    if (!item) {
      throw new NotFoundException(`Club / Événement avec ID ${id} non trouvé`);
    }
    return item;
  }

  async update(id: string, etablissementId: string, dto: UpdateClubEvenementDto) {
    const existant = await this.findOne(id, etablissementId);
    const dateDebut = dto.dateDebut ? new Date(dto.dateDebut) : existant.dateDebut;
    const dateFin = dto.dateFin ? new Date(dto.dateFin) : existant.dateFin;
    if (dateDebut && dateFin && dateFin < dateDebut) {
      throw new BadRequestException(
        'La date de fin doit être postérieure ou égale à la date de début',
      );
    }
    const updated = await this.prisma.clubEvenement.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.nom !== undefined ? { nom: dto.nom.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.lieu !== undefined
          ? { lieu: dto.lieu?.trim() || null }
          : {}),
        ...(dto.dateDebut !== undefined ? { dateDebut } : {}),
        ...(dto.dateFin !== undefined ? { dateFin } : {}),
      },
    });
    if (dto.nom !== undefined && dto.nom.trim() !== existant.nom) {
      await this.discussionSync.synchroniserNom(
        id,
        etablissementId,
        updated.nom,
      );
    }
    return updated;
  }

  async remove(id: string, etablissementId: string) {
    await this.findOne(id, etablissementId);
    const deleted = await this.prisma.clubEvenement.delete({ where: { id } });
    await this.discussionSync.supprimerPourClubEvenement(id, etablissementId);
    return deleted;
  }

  // Demandes de clubs en attente de validation
  findDemandes(etablissementId: string) {
    return this.prisma.clubEvenement.findMany({
      where: { etablissementId, type: 'CLUB', statut: 'EN_PREPARATION' },
      select: {
        id: true,
        nom: true,
        description: true,
        responsable: userSafe,
      },
    });
  }

  async changerStatut(
    id: string,
    statut: 'VALIDE' | 'ANNULE',
    user: JwtPayload,
  ) {
    const existant = await this.findOne(id, user.etablissementId);
    if (
      existant.type === TypeActivite.EVENEMENT &&
      user.role !== RoleUtilisateur.DIRECTEUR
    ) {
      throw new ForbiddenException(
        'La validation ou l’annulation d’un événement est réservée au Directeur',
      );
    }
    if (existant.statut === statut) {
      throw new BadRequestException(`Le statut est déjà ${statut}`);
    }
    if (statut === 'VALIDE' && existant.statut !== 'EN_PREPARATION') {
      throw new BadRequestException(
        'Seul un élément en préparation peut être validé',
      );
    }
    return this.prisma.clubEvenement.update({ where: { id }, data: { statut } });
  }

  async findByUtilisateur(
    utilisateurId: string,
    type: 'CLUB' | 'EVENEMENT',
    user: JwtPayload,
  ) {
    if (!this.estAdministrateur(user) && utilisateurId !== user.sub) {
      throw new ForbiddenException(
        'Vous ne pouvez consulter que vos propres clubs',
      );
    }
    return this.prisma.clubEvenement.findMany({
      where: {
        etablissementId: user.etablissementId,
        type,
        OR: [{ responsableId: utilisateurId }, { membres: { some: { utilisateurId } } }],
      },
      include: {
        responsable: userSafe,
        membres: { where: { utilisateurId }, include: { utilisateur: userSafe } },
      },
    });
  }
}
