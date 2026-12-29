import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateAuditLogDto } from './dto/create-audit-log.dto';
import { FiltresAuditLogDto } from './dto/filtres-audit-log.dto';
import {
  bornerTailleJsonAudit,
  estUuidValide,
  sanitiserPourAudit,
} from './audit-log.utils';

/** Ne sélectionne jamais `motDePasse` ni aucune donnée sensible du compte utilisateur. */
export const SELECT_UTILISATEUR_AUDIT = {
  id: true,
  nom: true,
  prenom: true,
  email: true,
  role: true,
  etablissementId: true,
} as const;

const LIMITE_LECTURE_MAX = 500;

/**
 * Accès au journal d'audit.
 *
 * - Le modèle `AuditLog` ne possède pas de colonne `etablissementId` : l'isolation entre
 *   établissements passe par la relation `utilisateur.etablissementId`.
 * - Les entrées sont **immuables** : aucune méthode de modification ni de suppression.
 */
@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    createAuditLogDto: CreateAuditLogDto,
    options?: { utilisateurId?: string | null; ipAdresse?: string | null },
  ) {
    if (
      createAuditLogDto.entiteId !== undefined &&
      !estUuidValide(createAuditLogDto.entiteId)
    ) {
      throw new BadRequestException(
        'Le champ entiteId doit être un UUID valide',
      );
    }

    const candidatUtilisateurId =
      options?.utilisateurId !== undefined
        ? options.utilisateurId
        : (createAuditLogDto.utilisateurId ?? null);
    const utilisateurId = await this.verifierUtilisateurExiste(
      candidatUtilisateurId,
    );

    const ancienneValeur =
      createAuditLogDto.ancienneValeur !== undefined
        ? bornerTailleJsonAudit(
            sanitiserPourAudit(createAuditLogDto.ancienneValeur),
          )
        : undefined;
    const nouvelleValeur =
      createAuditLogDto.nouvelleValeur !== undefined
        ? bornerTailleJsonAudit(
            sanitiserPourAudit(createAuditLogDto.nouvelleValeur),
          )
        : undefined;

    const data: Prisma.AuditLogUncheckedCreateInput = {
      action: createAuditLogDto.action.slice(0, 100),
      entite: createAuditLogDto.entite.slice(0, 50),
      utilisateurId,
      entiteId: createAuditLogDto.entiteId ?? null,
      ipAdresse: options?.ipAdresse
        ? options.ipAdresse.slice(0, 45)
        : (createAuditLogDto.ipAdresse ?? null),
    };
    if (ancienneValeur !== undefined) data.ancienneValeur = ancienneValeur;
    if (nouvelleValeur !== undefined) data.nouvelleValeur = nouvelleValeur;

    return this.prisma.auditLog.create({
      data,
      include: { utilisateur: { select: SELECT_UTILISATEUR_AUDIT } },
    });
  }

  async findAll(etablissementId: string, filtres: FiltresAuditLogDto = {}) {
    const where: Prisma.AuditLogWhereInput = {
      utilisateur: { is: { etablissementId } },
    };

    if (filtres.action) {
      where.action = { contains: filtres.action, mode: 'insensitive' };
    }
    if (filtres.entite) {
      where.entite = { contains: filtres.entite, mode: 'insensitive' };
    }
    if (filtres.utilisateurId) {
      if (!estUuidValide(filtres.utilisateurId)) {
        throw new BadRequestException(
          'Le filtre utilisateurId doit être un UUID valide',
        );
      }
      where.utilisateurId = filtres.utilisateurId;
    }

    const debut = this.parserDateFiltre(filtres.dateDebut, 'dateDebut');
    const fin = this.parserDateFiltre(filtres.dateFin, 'dateFin');
    if (debut && fin && debut.getTime() > fin.getTime()) {
      throw new BadRequestException(
        'La date de début doit être antérieure ou égale à la date de fin',
      );
    }
    if (debut || fin) {
      where.dateAction = {
        ...(debut ? { gte: debut } : {}),
        ...(fin ? { lte: fin } : {}),
      };
    }

    return this.prisma.auditLog.findMany({
      where,
      orderBy: { dateAction: 'desc' },
      take: LIMITE_LECTURE_MAX,
      include: { utilisateur: { select: SELECT_UTILISATEUR_AUDIT } },
    });
  }

  async findOne(id: string, etablissementId: string) {
    if (!estUuidValide(id)) {
      throw new BadRequestException(
        'L’identifiant de l’entrée d’audit doit être un UUID valide',
      );
    }

    const item = await this.prisma.auditLog.findFirst({
      where: { id, utilisateur: { is: { etablissementId } } },
      include: { utilisateur: { select: SELECT_UTILISATEUR_AUDIT } },
    });
    if (!item) {
      throw new NotFoundException('Entrée d’audit introuvable');
    }
    return item;
  }

  private parserDateFiltre(
    valeur: string | undefined,
    nomChamp: string,
  ): Date | undefined {
    if (valeur === undefined || valeur.trim() === '') {
      return undefined;
    }
    const date = new Date(valeur);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(
        `Le filtre ${nomChamp} doit être une date ISO 8601 valide`,
      );
    }
    return date;
  }

  private async verifierUtilisateurExiste(
    candidat: string | null,
  ): Promise<string | null> {
    if (!candidat || !estUuidValide(candidat)) {
      return null;
    }
    const existant = await this.prisma.utilisateur.findUnique({
      where: { id: candidat },
      select: { id: true },
    });
    return existant ? candidat : null;
  }
}
