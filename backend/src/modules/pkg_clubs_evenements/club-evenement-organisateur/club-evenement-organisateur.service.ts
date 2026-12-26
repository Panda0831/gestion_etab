import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoleUtilisateur } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionSynchronisationService } from '../../pkg_communication/discussion/discussion-synchronisation.service';
import { CreateClubEvenementOrganisateurDto } from './dto/create-club-evenement-organisateur.dto';
import { UpdateClubEvenementOrganisateurDto } from './dto/update-club-evenement-organisateur.dto';

const include = {
  clubEvenement: {
    select: {
      id: true,
      nom: true,
      type: true,
      statut: true,
      etablissementId: true,
      responsableId: true,
    },
  },
  utilisateur: {
    select: { id: true, nom: true, prenom: true, email: true },
  },
};

type ClubRef = { id: string; responsableId: string | null };

@Injectable()
export class ClubEvenementOrganisateurService {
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

  private async peutGerer(club: ClubRef, user: JwtPayload) {
    if (this.estAdministrateur(user) || club.responsableId === user.sub) {
      return;
    }
    const responsable = await this.prisma.clubEvenementOrganisateur.findFirst({
      where: {
        clubEvenementId: club.id,
        utilisateurId: user.sub,
        role: 'RESPONSABLE',
      },
    });
    if (!responsable) {
      throw new ForbiddenException(
        'Seuls le responsable ou la direction peuvent gérer les organisateurs',
      );
    }
  }

  async create(dto: CreateClubEvenementOrganisateurDto, user: JwtPayload) {
    const club = await this.prisma.clubEvenement.findFirst({
      where: { id: dto.clubEvenementId, etablissementId: user.etablissementId },
      select: { id: true, responsableId: true },
    });
    if (!club) {
      throw new NotFoundException('Club ou événement introuvable');
    }
    const cible = await this.prisma.utilisateur.findFirst({
      where: { id: dto.utilisateurId, etablissementId: user.etablissementId },
      select: { id: true },
    });
    if (!cible) {
      throw new BadRequestException(
        'L’organisateur doit appartenir à l’établissement',
      );
    }
    await this.peutGerer(club, user);

    const dejaOrganisateur =
      await this.prisma.clubEvenementOrganisateur.findUnique({
        where: {
          clubEvenementId_utilisateurId: {
            clubEvenementId: club.id,
            utilisateurId: dto.utilisateurId,
          },
        },
      });
    if (dejaOrganisateur) {
      throw new ConflictException('Cet utilisateur est déjà organisateur');
    }

    const organisateur = await this.prisma.clubEvenementOrganisateur.create({
      data: {
        clubEvenementId: club.id,
        utilisateurId: dto.utilisateurId,
        role: dto.role?.trim() || 'ORGANISATEUR',
      },
      include,
    });
    await this.discussionSync.synchroniserMembres(club.id, user.etablissementId);
    return organisateur;
  }

  findAll(user: JwtPayload) {
    return this.prisma.clubEvenementOrganisateur.findMany({
      where: { clubEvenement: { etablissementId: user.etablissementId } },
      include,
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.clubEvenementOrganisateur.findFirst({
      where: { id, clubEvenement: { etablissementId: user.etablissementId } },
      include,
    });
    if (!item) {
      throw new NotFoundException(
        `ClubEvenementOrganisateur avec ID ${id} non trouvé`,
      );
    }
    return item;
  }

  async update(
    id: string,
    dto: UpdateClubEvenementOrganisateurDto,
    user: JwtPayload,
  ) {
    const existant = await this.findOne(id, user);
    await this.peutGerer(existant.clubEvenement, user);
    return this.prisma.clubEvenementOrganisateur.update({
      where: { id },
      data: { role: dto.role?.trim() || 'ORGANISATEUR' },
      include,
    });
  }

  async remove(id: string, user: JwtPayload) {
    const existant = await this.findOne(id, user);
    const soiMeme = existant.utilisateurId === user.sub;
    if (soiMeme && existant.role === 'RESPONSABLE') {
      throw new BadRequestException(
        'Le responsable ne peut pas se retirer des organisateurs',
      );
    }
    if (!soiMeme) {
      await this.peutGerer(existant.clubEvenement, user);
    }
    const deleted = await this.prisma.clubEvenementOrganisateur.delete({
      where: { id },
    });
    await this.discussionSync.synchroniserMembres(
      existant.clubEvenement.id,
      user.etablissementId,
    );
    return deleted;
  }
}
