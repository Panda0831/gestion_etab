import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  RoleMembre,
  RoleUtilisateur,
  StatutEvenement,
  TypeActivite,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { DiscussionSynchronisationService } from '../../pkg_communication/discussion/discussion-synchronisation.service';
import { CreateClubEvenementMembreDto } from './dto/create-club-evenement-membre.dto';
import { UpdateClubEvenementMembreDto } from './dto/update-club-evenement-membre.dto';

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
export class ClubEvenementMembreService {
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
    const bureau = await this.prisma.clubEvenementMembre.findFirst({
      where: {
        clubEvenementId: club.id,
        utilisateurId: user.sub,
        role: RoleMembre.BUREAU,
      },
    });
    if (!bureau) {
      throw new ForbiddenException(
        'Seuls le responsable, le bureau ou la direction peuvent gérer les membres',
      );
    }
  }

  async create(dto: CreateClubEvenementMembreDto, user: JwtPayload) {
    const club = await this.prisma.clubEvenement.findFirst({
      where: { id: dto.clubEvenementId, etablissementId: user.etablissementId },
      select: {
        id: true,
        nom: true,
        type: true,
        statut: true,
        dateFin: true,
        responsableId: true,
      },
    });
    if (!club) {
      throw new NotFoundException('Club ou événement introuvable');
    }
    if (club.statut !== StatutEvenement.VALIDE) {
      throw new BadRequestException(
        'Seuls les clubs et événements validés acceptent des adhésions',
      );
    }
    if (
      club.type === TypeActivite.EVENEMENT &&
      club.dateFin &&
      club.dateFin < new Date()
    ) {
      throw new BadRequestException('Cet événement est déjà terminé');
    }

    const cible = await this.prisma.utilisateur.findFirst({
      where: { id: dto.utilisateurId, etablissementId: user.etablissementId },
      select: { id: true },
    });
    if (!cible) {
      throw new BadRequestException(
        'Le membre doit appartenir à l’établissement',
      );
    }

    const soiMeme = dto.utilisateurId === user.sub;
    let role = dto.role ?? RoleMembre.MEMBRE;
    if (soiMeme) {
      if (club.responsableId === user.sub) {
        throw new BadRequestException(
          'Le responsable est déjà membre du bureau',
        );
      }
      role = RoleMembre.MEMBRE; // Interdit l'auto-promotion
    } else {
      await this.peutGerer(club, user);
    }

    const dejaMembre = await this.prisma.clubEvenementMembre.findUnique({
      where: {
        clubEvenementId_utilisateurId: {
          clubEvenementId: club.id,
          utilisateurId: dto.utilisateurId,
        },
      },
    });
    if (dejaMembre) {
      throw new ConflictException('Cet utilisateur est déjà membre');
    }

    const membre = await this.prisma.clubEvenementMembre.create({
      data: { clubEvenementId: club.id, utilisateurId: dto.utilisateurId, role },
      include,
    });
    await this.discussionSync.synchroniserMembres(club.id, user.etablissementId);
    return membre;
  }

  findAll(user: JwtPayload) {
    return this.prisma.clubEvenementMembre.findMany({
      where: { clubEvenement: { etablissementId: user.etablissementId } },
      include,
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.clubEvenementMembre.findFirst({
      where: { id, clubEvenement: { etablissementId: user.etablissementId } },
      include,
    });
    if (!item) {
      throw new NotFoundException(
        `ClubEvenementMembre avec ID ${id} non trouvé`,
      );
    }
    return item;
  }

  async update(
    id: string,
    dto: UpdateClubEvenementMembreDto,
    user: JwtPayload,
  ) {
    const existant = await this.findOne(id, user);
    await this.peutGerer(existant.clubEvenement, user);

    if (
      existant.utilisateurId === existant.clubEvenement.responsableId &&
      dto.role !== RoleMembre.BUREAU
    ) {
      throw new BadRequestException(
        'Le responsable doit conserver le rôle BUREAU',
      );
    }

    return this.prisma.clubEvenementMembre.update({
      where: { id },
      data: { role: dto.role },
      include,
    });
  }

  async remove(id: string, user: JwtPayload) {
    const existant = await this.findOne(id, user);
    const soiMeme = existant.utilisateurId === user.sub;
    if (
      soiMeme &&
      existant.utilisateurId === existant.clubEvenement.responsableId
    ) {
      throw new BadRequestException(
        'Le responsable ne peut pas quitter le club',
      );
    }
    if (!soiMeme) {
      await this.peutGerer(existant.clubEvenement, user);
    }
    const deleted = await this.prisma.clubEvenementMembre.delete({
      where: { id },
    });
    await this.discussionSync.synchroniserMembres(
      existant.clubEvenement.id,
      user.etablissementId,
    );
    return deleted;
  }
}
