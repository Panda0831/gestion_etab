import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { Observable, from, map, mergeMap } from 'rxjs';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import {
  construireActionAudit,
  construireNouvelleValeurAudit,
  estObjetNonTableau,
  estUuidValide,
  resoudreEntiteAudit,
} from './audit-log.utils';

export const SKIP_AUDIT_LOG_KEY = 'skipAuditLog';

/** Permet d'exclure explicitement une route ou un contrôleur de l'audit automatique. */
export const SkipAuditLog = () => SetMetadata(SKIP_AUDIT_LOG_KEY, true);

const METHODES_AUDITEES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

interface RequeteHttpAudit {
  method?: string;
  originalUrl?: string;
  url?: string;
  ip?: string;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
  route?: { path?: unknown };
  socket?: { remoteAddress?: string };
  user?: JwtPayload;
}

interface ResultatReponseAudit {
  statusCode?: number;
}

interface ContexteJournalisation {
  methode: string;
  chemin: string;
  routePath: string;
  nomControleur: string;
  params: Record<string, unknown>;
  query: Record<string, unknown>;
  corps: unknown;
  user?: JwtPayload;
  ipAdresse: string | null;
  lireStatusCode: () => number;
}

/**
 * Intercepteur transversal (`APP_INTERCEPTOR`) : consigne dans `AuditLog` toute requête
 * de modification réussie (`POST`, `PUT`, `PATCH`, `DELETE` renvoyant un statut `2xx`).
 *
 * Garanties :
 * - ne modifie ni ne fait échouer jamais la réponse métier (toute erreur d'écriture est capturée et journalisée en `warn`) ;
 * - masque les mots de passe, jetons et secrets avant persistance et borne la taille du JSON ;
 * - n'inscrit `entiteId` (colonne `@db.Uuid`) et `utilisateurId` (clé étrangère) que si valides et existants en base ;
 * - exclut `/audit-log` pour éviter toute récursion ou double écriture.
 */
@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditLogInterceptor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType<string>() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<RequeteHttpAudit>();
    const response = http.getResponse<ResultatReponseAudit>();

    const methode = (request.method ?? 'GET').toUpperCase();
    if (!METHODES_AUDITEES.has(methode)) {
      return next.handle();
    }

    const urlBrute = request.originalUrl || request.url || '/';
    const chemin = urlBrute.split('?')[0] || '/';
    if (chemin === '/audit-log' || chemin.startsWith('/audit-log/')) {
      return next.handle();
    }

    const ignore = this.reflector.getAllAndOverride<boolean>(
      SKIP_AUDIT_LOG_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (ignore === true) {
      return next.handle();
    }

    const cheminRouteBrut = request.route?.path;
    const routePath =
      typeof cheminRouteBrut === 'string' && cheminRouteBrut.startsWith('/')
        ? cheminRouteBrut
        : chemin;

    const contexte: ContexteJournalisation = {
      methode,
      chemin,
      routePath,
      nomControleur: context.getClass()?.name ?? '',
      params: { ...(request.params ?? {}) },
      query: { ...(request.query ?? {}) },
      corps: estObjetNonTableau(request.body)
        ? { ...request.body }
        : request.body,
      user: request.user,
      ipAdresse:
        (typeof request.ip === 'string' && request.ip) ||
        request.socket?.remoteAddress ||
        null,
      lireStatusCode: () => response.statusCode ?? 200,
    };

    return next
      .handle()
      .pipe(
        mergeMap((resultat: unknown) =>
          from(this.journaliserEnTouteSecurite(contexte, resultat)).pipe(
            map(() => resultat),
          ),
        ),
      );
  }

  private async journaliserEnTouteSecurite(
    contexte: ContexteJournalisation,
    resultat: unknown,
  ): Promise<void> {
    try {
      const statusCode = contexte.lireStatusCode();
      if (statusCode < 200 || statusCode >= 300) {
        return;
      }

      const utilisateurId = await this.resoudreUtilisateurId(
        contexte.user,
        resultat,
      );

      const entiteIdCandidat = [
        contexte.params.id,
        estObjetNonTableau(resultat) ? resultat.id : undefined,
        estObjetNonTableau(resultat) && estObjetNonTableau(resultat.utilisateur)
          ? resultat.utilisateur.id
          : undefined,
      ].find((valeur) => estUuidValide(valeur));

      const nouvelleValeur = construireNouvelleValeurAudit({
        method: contexte.methode,
        body: contexte.corps,
        query: contexte.query,
        params: contexte.params,
      });

      const data: Prisma.AuditLogUncheckedCreateInput = {
        action: construireActionAudit(contexte.methode, contexte.routePath),
        entite: resoudreEntiteAudit(contexte.nomControleur, contexte.chemin),
        utilisateurId,
        entiteId: entiteIdCandidat ?? null,
        ipAdresse: contexte.ipAdresse ? contexte.ipAdresse.slice(0, 45) : null,
      };
      if (nouvelleValeur !== undefined) {
        data.nouvelleValeur = nouvelleValeur;
      }

      await this.prisma.auditLog.create({ data });
    } catch (erreur) {
      const detail =
        erreur instanceof Error ? erreur.message : 'erreur non identifiée';
      this.logger.warn(
        `Écriture du journal d’audit impossible (${contexte.methode} ${contexte.chemin}) : ${detail}`,
      );
    }
  }

  /**
   * Résout l'utilisateur à l'origine de l'action :
   * - le `sub` du JWT s'il est un UUID existant en base ;
   * - sinon (routes publiques login/register), l'utilisateur retourné dans la réponse ;
   * - sinon `null` (évite l'erreur de clé étrangère Prisma `P2003` sur les `sub` fictifs).
   */
  private async resoudreUtilisateurId(
    user: JwtPayload | undefined,
    resultat: unknown,
  ): Promise<string | null> {
    let candidat: string | null = estUuidValide(user?.sub) ? user.sub : null;

    if (!candidat && estObjetNonTableau(resultat)) {
      const utilisateurRetourne = resultat.utilisateur;
      if (
        estObjetNonTableau(utilisateurRetourne) &&
        estUuidValide(utilisateurRetourne.id)
      ) {
        candidat = utilisateurRetourne.id;
      }
    }

    if (!candidat) {
      return null;
    }

    const existant = await this.prisma.utilisateur.findUnique({
      where: { id: candidat },
      select: { id: true },
    });
    return existant ? candidat : null;
  }
}
