import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoleMembre, RoleUtilisateur, TypeActivite } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateActiviteDto } from './dto/create-activite.dto';
import { UpdateActiviteDto } from './dto/update-activite.dto';

const include = {
  clubEvenement: {
    select: { id: true, nom: true, type: true, statut: true },
  },
};

type ClubRef = { id: string; type: TypeActivite; responsableId: string | null };

@Injectable()
export class ActiviteService {
  constructor(private readonly prisma: PrismaService) {}

  private estAdministrateur(user: JwtPayload) {
    return (
      user.role === RoleUtilisateur.DIRECTEUR ||
      user.role === RoleUtilisateur.SECRETAIRE
    );
  }

  private async clubDuEtablissement(clubEvenementId: string, user: JwtPayload) {
    const club = await this.prisma.clubEvenement.findFirst({
      where: { id: clubEvenementId, etablissementId: user.etablissementId },
      select: { id: true, type: true, responsableId: true },
    });
    if (!club) {
      throw new NotFoundException('Club ou événement introuvable');
    }
    return club;
  }

  private async peutGerer(club: ClubRef, user: JwtPayload) {
    if (this.estAdministrateur(user) || club.responsableId === user.sub) {
      return;
    }
    if (club.type === TypeActivite.CLUB) {
      const bureau = await this.prisma.clubEvenementMembre.findFirst({
        where: {
          clubEvenementId: club.id,
          utilisateurId: user.sub,
          role: RoleMembre.BUREAU,
        },
      });
      if (bureau) return;
    } else {
      const organisateur = await this.prisma.clubEvenementOrganisateur.findFirst(
        {
          where: { clubEvenementId: club.id, utilisateurId: user.sub },
        },
      );
      if (organisateur) return;
    }
    throw new ForbiddenException(
      'Seuls le responsable, le bureau ou la direction peuvent gérer l’agenda',
    );
  }

  async create(dto: CreateActiviteDto, user: JwtPayload) {
    const titre = dto.titre.trim();
    if (!titre) {
      throw new BadRequestException('Le titre est requis');
    }
    const club = await this.clubDuEtablissement(dto.clubEvenementId, user);
    await this.peutGerer(club, user);

    return this.prisma.activite.create({
      data: {
        clubEvenementId: club.id,
        titre,
        description: dto.description?.trim() || null,
        dateActivite: new Date(dto.dateActivite),
        lieu: dto.lieu?.trim() || null,
      },
      include,
    });
  }

  async findAll(user: JwtPayload, clubEvenementId?: string) {
    if (clubEvenementId) {
      await this.clubDuEtablissement(clubEvenementId, user);
    }
    return this.prisma.activite.findMany({
      where: {
        ...(clubEvenementId
          ? { clubEvenementId }
          : { clubEvenement: { etablissementId: user.etablissementId } }),
      },
      include,
      orderBy: { dateActivite: 'asc' },
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.activite.findFirst({
      where: { id, clubEvenement: { etablissementId: user.etablissementId } },
      include,
    });
    if (!item) {
      throw new NotFoundException(`Activité avec ID ${id} non trouvée`);
    }
    return item;
  }

  async update(id: string, dto: UpdateActiviteDto, user: JwtPayload) {
    const existant = await this.findOne(id, user);
    const club = await this.clubDuEtablissement(
      existant.clubEvenementId,
      user,
    );
    await this.peutGerer(club, user);

    return this.prisma.activite.update({
      where: { id },
      data: {
        ...(dto.titre !== undefined ? { titre: dto.titre.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.dateActivite !== undefined
          ? { dateActivite: new Date(dto.dateActivite) }
          : {}),
        ...(dto.lieu !== undefined ? { lieu: dto.lieu?.trim() || null } : {}),
      },
      include,
    });
  }

  async remove(id: string, user: JwtPayload) {
    const existant = await this.findOne(id, user);
    const club = await this.clubDuEtablissement(
      existant.clubEvenementId,
      user,
    );
    await this.peutGerer(club, user);
    return this.prisma.activite.delete({ where: { id } });
  }
}
