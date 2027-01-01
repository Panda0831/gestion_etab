import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur, StatutPointage } from '@prisma/client';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../../prisma/prisma.service';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreatePointageDto } from './dto/create-pointage.dto';
import { UpdatePointageDto } from './dto/update-pointage.dto';
import {
  LIMITE_POINTAGE_DEFAUT,
  LIMITE_POINTAGE_MAX,
  QueryPointageDto,
} from './dto/query-pointage.dto';
import {
  convertirHeureEnDateUtc,
  debutJourUtc,
  determinerStatutPointage,
  heureDepuisInstant,
  jourCourantUtc,
  lireHeureLimiteArrivee,
} from './pointage-heure.util';

const SELECT_PROFESSEUR_POINTAGE = {
  id: true,
  nom: true,
  prenom: true,
  email: true,
  role: true,
  telephone: true,
  etablissementId: true,
} as const;

const INCLUSION_POINTAGE = {
  professeur: { select: SELECT_PROFESSEUR_POINTAGE },
} as const;

@Injectable()
export class PointageService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createPointageDto: CreatePointageDto, user: JwtPayload) {
    const heureArrivee = createPointageDto.heureArrivee
      ? convertirHeureEnDateUtc(createPointageDto.heureArrivee)
      : null;
    const heureDepart = createPointageDto.heureDepart
      ? convertirHeureEnDateUtc(createPointageDto.heureDepart)
      : null;
    this.assertIntervalleHoraire(heureArrivee, heureDepart);

    await this.verifierProfesseurDansEtablissement(
      createPointageDto.professeurId,
      user.etablissementId,
    );

    const datePointage = debutJourUtc(createPointageDto.datePointage);
    await this.verifierAbsenceDoublon(
      createPointageDto.professeurId,
      datePointage,
    );

    const statut = determinerStatutPointage({
      statut: createPointageDto.statut,
      heureArrivee,
      heureLimite: lireHeureLimiteArrivee(),
    });

    try {
      return await this.prisma.pointage.create({
        data: {
          professeurId: createPointageDto.professeurId,
          datePointage,
          heureArrivee,
          heureDepart,
          statut,
        },
        include: INCLUSION_POINTAGE,
      });
    } catch (erreur) {
      this.relancerErreurPointage(erreur);
    }
  }

  async findAll(user: JwtPayload, query: QueryPointageDto = {}) {
    const where: Prisma.PointageWhereInput = {
      ...this.construireFiltresCommun(query),
      professeur: { etablissementId: user.etablissementId },
    };
    if (query.professeurId) {
      where.professeurId = query.professeurId;
    }
    return this.executerRecherchePaginee(where, query);
  }

  async findMoi(user: JwtPayload, query: QueryPointageDto = {}) {
    const where: Prisma.PointageWhereInput = {
      ...this.construireFiltresCommun(query),
      professeurId: user.sub,
      professeur: { etablissementId: user.etablissementId },
    };
    return this.executerRecherchePaginee(where, query);
  }

  async findByProfesseur(
    professeurId: string,
    user: JwtPayload,
    query: QueryPointageDto = {},
  ) {
    if (!isUUID(professeurId)) {
      throw new BadRequestException('Identifiant professeur invalide');
    }
    await this.verifierProfesseurDansEtablissement(
      professeurId,
      user.etablissementId,
    );

    const where: Prisma.PointageWhereInput = {
      ...this.construireFiltresCommun(query),
      professeurId,
      professeur: { etablissementId: user.etablissementId },
    };
    return this.executerRecherchePaginee(where, query);
  }

  async findOne(id: string, user: JwtPayload) {
    if (!isUUID(id)) {
      throw new BadRequestException('Identifiant de pointage invalide');
    }
    const pointage = await this.prisma.pointage.findFirst({
      where: {
        id,
        professeur: { etablissementId: user.etablissementId },
        ...(user.role === RoleUtilisateur.PROFESSEUR
          ? { professeurId: user.sub }
          : {}),
      },
      include: INCLUSION_POINTAGE,
    });
    if (!pointage) {
      throw new NotFoundException('Pointage introuvable');
    }
    return pointage;
  }

  async update(
    id: string,
    updatePointageDto: UpdatePointageDto,
    user: JwtPayload,
  ) {
    const existant = await this.findOne(id, user);

    const heureArrivee =
      updatePointageDto.heureArrivee !== undefined
        ? updatePointageDto.heureArrivee
          ? convertirHeureEnDateUtc(updatePointageDto.heureArrivee)
          : null
        : existant.heureArrivee;
    const heureDepart =
      updatePointageDto.heureDepart !== undefined
        ? updatePointageDto.heureDepart
          ? convertirHeureEnDateUtc(updatePointageDto.heureDepart)
          : null
        : existant.heureDepart;
    this.assertIntervalleHoraire(heureArrivee, heureDepart);

    const datePointage = updatePointageDto.datePointage
      ? debutJourUtc(updatePointageDto.datePointage)
      : existant.datePointage;
    if (updatePointageDto.datePointage !== undefined) {
      await this.verifierAbsenceDoublon(
        existant.professeurId,
        datePointage,
        id,
      );
    }

    let statut: StatutPointage = existant.statut;
    if (updatePointageDto.statut !== undefined) {
      statut = updatePointageDto.statut;
    } else if (updatePointageDto.heureArrivee !== undefined) {
      statut = determinerStatutPointage({
        heureArrivee,
        heureLimite: lireHeureLimiteArrivee(),
      });
    }

    try {
      return await this.prisma.pointage.update({
        where: { id },
        data: { datePointage, heureArrivee, heureDepart, statut },
        include: INCLUSION_POINTAGE,
      });
    } catch (erreur) {
      this.relancerErreurPointage(erreur);
    }
  }

  async remove(id: string, user: JwtPayload) {
    await this.findOne(id, user);
    return this.prisma.pointage.delete({
      where: { id },
      include: INCLUSION_POINTAGE,
    });
  }

  /**
   * Pointage d'arrivée par le professeur lui-même : heure serveur actuelle (UTC)
   * jamais fournie par le client, un seul pointage par jour (`409` sinon).
   */
  async pointerArriveeMoi(user: JwtPayload, maintenant: Date = new Date()) {
    const datePointage = jourCourantUtc(maintenant);
    const heureArrivee = heureDepuisInstant(maintenant);

    const existant = await this.prisma.pointage.findFirst({
      where: { professeurId: user.sub, datePointage },
      select: { id: true },
    });
    if (existant) {
      throw new ConflictException(
        'Vous avez déjà enregistré votre arrivée aujourd’hui',
      );
    }

    const statut = determinerStatutPointage({
      heureArrivee,
      heureLimite: lireHeureLimiteArrivee(),
    });

    try {
      return await this.prisma.pointage.create({
        data: {
          professeurId: user.sub,
          datePointage,
          heureArrivee,
          heureDepart: null,
          statut,
        },
        include: INCLUSION_POINTAGE,
      });
    } catch (erreur) {
      this.relancerErreurPointage(erreur);
    }
  }

  /**
   * Pointage de départ par le professeur lui-même : nécessite une arrivée le jour
   * même (`404` sinon), refuse un second départ (`400`), heure serveur actuelle.
   */
  async pointerDepartMoi(user: JwtPayload, maintenant: Date = new Date()) {
    const datePointage = jourCourantUtc(maintenant);
    const existant = await this.prisma.pointage.findFirst({
      where: { professeurId: user.sub, datePointage },
    });
    if (!existant) {
      throw new NotFoundException(
        'Aucune arrivée enregistrée aujourd’hui : veuillez d’abord pointer votre arrivée',
      );
    }
    if (existant.heureDepart) {
      throw new BadRequestException(
        'Votre heure de départ a déjà été enregistrée aujourd’hui',
      );
    }

    const heureDepart = heureDepuisInstant(maintenant);
    this.assertIntervalleHoraire(existant.heureArrivee, heureDepart);

    return this.prisma.pointage.update({
      where: { id: existant.id },
      data: { heureDepart },
      include: INCLUSION_POINTAGE,
    });
  }

  private async verifierProfesseurDansEtablissement(
    professeurId: string,
    etablissementId: string,
  ): Promise<void> {
    const professeur = await this.prisma.utilisateur.findFirst({
      where: { id: professeurId, etablissementId },
      select: { id: true, role: true },
    });
    if (!professeur) {
      throw new NotFoundException(
        'Professeur introuvable dans cet établissement',
      );
    }
    if (professeur.role !== RoleUtilisateur.PROFESSEUR) {
      throw new BadRequestException(
        'L’utilisateur indiqué n’a pas le rôle professeur',
      );
    }
  }

  private async verifierAbsenceDoublon(
    professeurId: string,
    datePointage: Date,
    excludeId?: string,
  ): Promise<void> {
    const existant = await this.prisma.pointage.findFirst({
      where: {
        professeurId,
        datePointage,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (existant) {
      throw new ConflictException(
        'Un pointage existe déjà pour ce professeur à cette date',
      );
    }
  }

  private assertIntervalleHoraire(
    heureArrivee: Date | null,
    heureDepart: Date | null,
  ): void {
    if (
      heureArrivee &&
      heureDepart &&
      heureDepart.getTime() < heureArrivee.getTime()
    ) {
      throw new BadRequestException(
        'L’heure de départ doit être postérieure ou égale à l’heure d’arrivée',
      );
    }
  }

  private construireFiltresCommun(
    query: QueryPointageDto,
  ): Prisma.PointageWhereInput {
    const filtres: Prisma.PointageWhereInput = {};
    if (query.statut) {
      filtres.statut = query.statut;
    }

    if (query.date) {
      filtres.datePointage = debutJourUtc(query.date);
    } else if (query.dateDebut || query.dateFin) {
      const debut = query.dateDebut ? debutJourUtc(query.dateDebut) : undefined;
      const fin = query.dateFin ? debutJourUtc(query.dateFin) : undefined;
      if (debut && fin && debut.getTime() > fin.getTime()) {
        throw new BadRequestException(
          'La date de début doit être antérieure ou égale à la date de fin',
        );
      }
      filtres.datePointage = {
        ...(debut ? { gte: debut } : {}),
        ...(fin ? { lte: fin } : {}),
      };
    }

    return filtres;
  }

  private async executerRecherchePaginee(
    where: Prisma.PointageWhereInput,
    query: QueryPointageDto,
  ) {
    const pageValide =
      query.page !== undefined && Number.isFinite(query.page) && query.page >= 1
        ? Math.floor(query.page)
        : 1;
    const limitValide =
      query.limit !== undefined &&
      Number.isFinite(query.limit) &&
      query.limit >= 1
        ? Math.min(Math.floor(query.limit), LIMITE_POINTAGE_MAX)
        : LIMITE_POINTAGE_DEFAUT;
    const skip = (pageValide - 1) * limitValide;

    const [data, total] = await Promise.all([
      this.prisma.pointage.findMany({
        where,
        skip,
        take: limitValide,
        orderBy: [{ datePointage: 'desc' }, { createdAt: 'desc' }],
        include: INCLUSION_POINTAGE,
      }),
      this.prisma.pointage.count({ where }),
    ]);

    return {
      data,
      total,
      page: pageValide,
      limit: limitValide,
      totalPages: Math.ceil(total / limitValide),
    };
  }

  private relancerErreurPointage(erreur: unknown): never {
    if (
      erreur instanceof Prisma.PrismaClientKnownRequestError &&
      erreur.code === 'P2002'
    ) {
      throw new ConflictException(
        'Un pointage existe déjà pour ce professeur à cette date',
      );
    }
    throw erreur;
  }
}
