import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { Prisma } from '@prisma/client';
import { MulterError } from 'multer';
import { STATUS_CODES } from 'http';
import { getRequestId } from '../logging/request-context';

export interface CorpsErreurNormalise {
  statusCode: number;
  message: string | string[];
  error: string;
  timestamp: string;
  path: string;
}

export interface ErreurMappee {
  status: number;
  message: string | string[];
  errorBrut?: unknown;
  detailServeur?: string;
}

export const MESSAGE_ERREUR_INTERNE_FR =
  'Une erreur interne est survenue. Veuillez réessayer plus tard.';
export const MESSAGE_JSON_INVALIDE_FR =
  'Le corps de la requête JSON est malformé ou invalide.';

/**
 * Libellés HTTP standards conservés dans le champ `error` (compatibles avec les
 * exemples OpenAPI `ApiErrorResponseDto` et avec le client frontend `erreurs.ts`).
 * On fixe notamment 413 à « Payload Too Large » (libellé historique attendu).
 */
export const RAISONS_HTTP: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  402: 'Payment Required',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  411: 'Length Required',
  412: 'Precondition Failed',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity',
  423: 'Locked',
  428: 'Precondition Required',
  429: 'Too Many Requests',
  431: 'Request Header Fields Too Large',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
};

/** Messages de repli en français lorsque l'exception ne fournit pas de message métier exploitable. */
export const MESSAGES_HTTP_FR: Record<number, string> = {
  400: 'La requête contient des données invalides.',
  401: 'Authentification requise : jeton manquant, invalide ou expiré.',
  403: 'Vous n’avez pas les droits nécessaires pour effectuer cette action.',
  404: 'La ressource demandée est introuvable.',
  405: 'Cette méthode n’est pas autorisée sur cette ressource.',
  406: 'Le format de réponse demandé n’est pas acceptable.',
  408: 'Le délai d’attente de la requête a expiré.',
  409: 'Cette action entre en conflit avec une donnée déjà existante.',
  410: 'La ressource demandée n’est plus disponible.',
  411: 'La longueur du contenu est requise (en-tête Content-Length).',
  412: 'Une condition préalable à la requête n’est pas satisfaite.',
  413: 'Le corps de la requête dépasse la taille maximale autorisée.',
  415: 'Le format ou l’encodage du contenu envoyé n’est pas pris en charge.',
  422: 'Certaines informations fournies ne sont pas valides.',
  423: 'La ressource est actuellement verrouillée.',
  428: 'Une condition préalable doit être indiquée dans la requête.',
  429: 'Trop de requêtes effectuées, veuillez patienter avant de réessayer.',
  431: 'Les en-têtes de la requête dépassent la taille maximale autorisée.',
  500: MESSAGE_ERREUR_INTERNE_FR,
  501: 'Cette fonctionnalité n’est pas disponible.',
  502: 'Le serveur est temporairement injoignable (erreur de passerelle).',
  503: 'Le service est temporairement indisponible. Veuillez réessayer plus tard.',
  504: 'Le délai de réponse du serveur a expiré. Veuillez réessayer.',
};

/** Libellés anglais génériques (Nest, Express, http-errors, throttler) à remplacer par du français. */
const LIBELLES_TECHNIQUES_GENERIQUES = new Set<string>(
  [
    ...Object.values(STATUS_CODES),
    ...Object.values(RAISONS_HTTP),
    'Internal server error',
    'ThrottlerException: Too Many Requests',
    'Request Entity Too Large',
  ].filter((v): v is string => typeof v === 'string'),
);

export function messageRepliHttp(status: number): string {
  if (MESSAGES_HTTP_FR[status]) {
    return MESSAGES_HTTP_FR[status];
  }
  return status >= 500
    ? MESSAGE_ERREUR_INTERNE_FR
    : 'La requête n’a pas pu être traitée.';
}

export function raisonHttp(status: number, errorBrut?: unknown): string {
  if (RAISONS_HTTP[status]) {
    return RAISONS_HTTP[status];
  }
  if (STATUS_CODES[status]) {
    return STATUS_CODES[status];
  }
  if (typeof errorBrut === 'string' && errorBrut.trim()) {
    return errorBrut.trim();
  }
  return 'Error';
}

/** Détecte les messages de SyntaxError levés par JSON.parse / body-parser. */
export function estMessageJsonInvalide(message: string): boolean {
  return (
    /^Unexpected token/i.test(message) ||
    /Unexpected end of JSON input/i.test(message) ||
    /in JSON at position \d+/i.test(message) ||
    /is not valid JSON$/i.test(message) ||
    /^Expected .* in JSON/i.test(message) ||
    /^(Bad control character|Bad escaped character|Bad Unicode escape|No number after minus sign|Unexpected number|Unexpected string|Unterminated string) in JSON/i.test(
      message,
    )
  );
}

/**
 * Traduit en français les messages techniques anglais de Nest, Express, Multer, JWT ou body-parser,
 * tout en conservant intacts les messages métier déjà rédigés en français.
 * Pour tout statut 5xx, renvoie systématiquement un message générique non sensible.
 */
export function traduireMessageTechniqueHttp(
  message: string,
  status: number,
): string {
  if (status >= 500) {
    return messageRepliHttp(status);
  }

  const trimmed = message.trim();
  if (!trimmed) {
    return messageRepliHttp(status);
  }

  if (estMessageJsonInvalide(trimmed)) {
    return MESSAGE_JSON_INVALIDE_FR;
  }
  if (/^Failed to decode param/i.test(trimmed)) {
    return 'Un paramètre de l’URL est mal encodé ou invalide.';
  }

  const traductionsExactes: Record<string, string> = {
    'request entity too large': messageRepliHttp(413),
    'PayloadTooLargeError: request entity too large': messageRepliHttp(413),
    'File too large': 'Le fichier dépasse la taille maximale autorisée.',
    'Too many files': 'Trop de fichiers ont été envoyés dans cette requête.',
    'Too few files': 'Le nombre de fichiers envoyés est insuffisant.',
    'Unexpected field': 'Un champ de fichier inattendu a été envoyé.',
    'Unexpected file field': 'Un champ de fichier inattendu a été envoyé.',
    'jwt malformed':
      'Votre jeton de session est invalide. Veuillez vous reconnecter.',
    'jwt expired': 'Votre session a expiré. Veuillez vous reconnecter.',
    'jwt not active': 'Votre jeton de session n’est pas encore actif.',
  };
  if (traductionsExactes[trimmed]) {
    return traductionsExactes[trimmed];
  }

  const matchCannot = trimmed.match(
    /^Cannot\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s+(\S+)/i,
  );
  if (matchCannot) {
    const methode = matchCannot[1].toUpperCase();
    const cheminSansQuery = matchCannot[2].split('?')[0] || '/';
    return `La ressource demandée est introuvable (${methode} ${cheminSansQuery}).`;
  }

  if (LIBELLES_TECHNIQUES_GENERIQUES.has(trimmed)) {
    return messageRepliHttp(status);
  }

  return trimmed;
}

/** Mappe un code d'erreur Prisma connu vers un statut HTTP cohérent et un message français. */
export function mapperCodePrisma(code: string): ErreurMappee | null {
  switch (code) {
    case 'P2002':
      return {
        status: HttpStatus.CONFLICT,
        message:
          'Un enregistrement identique existe déjà (contrainte d’unicité violée).',
      };
    case 'P2003':
      return {
        status: HttpStatus.CONFLICT,
        message:
          'Opération impossible : cette référence est invalide ou ces données sont liées à d’autres enregistrements.',
      };
    case 'P2001':
      return {
        status: HttpStatus.NOT_FOUND,
        message: 'La ressource demandée est introuvable.',
      };
    case 'P2025':
      return {
        status: HttpStatus.NOT_FOUND,
        message:
          'La ressource demandée est introuvable ou a déjà été supprimée.',
      };
    case 'P2023':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'Le format d’un identifiant ou d’une valeur transmise est invalide.',
      };
    case 'P2000':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Une valeur fournie dépasse la longueur maximale autorisée.',
      };
    case 'P2005':
    case 'P2006':
    case 'P2007':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Une valeur fournie n’est pas valide pour le type attendu.',
      };
    case 'P2014':
      return {
        status: HttpStatus.CONFLICT,
        message:
          'Les données violent une règle d’intégrité ou de relation requise.',
      };
    case 'P2034':
      return {
        status: HttpStatus.CONFLICT,
        message: 'Conflit de mise à jour simultanée, veuillez réessayer.',
      };
    default:
      return null;
  }
}

/** Mappe les codes d'erreur de Multer (upload multipart) en 413 ou 400 avec messages français. */
export function mapperCodeMulter(code: string): ErreurMappee {
  switch (code) {
    case 'LIMIT_FILE_SIZE':
      return {
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        message: 'Le fichier dépasse la taille maximale autorisée.',
      };
    case 'LIMIT_FILE_COUNT':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Trop de fichiers ont été envoyés dans cette requête.',
      };
    case 'LIMIT_UNEXPECTED_FILE':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'Un champ de fichier inattendu a été envoyé ou dépasse le nombre de fichiers autorisé.',
      };
    case 'LIMIT_FIELD_COUNT':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Trop de champs ont été envoyés dans le formulaire.',
      };
    case 'LIMIT_PART_COUNT':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Le formulaire multipart contient trop de parties.',
      };
    case 'LIMIT_FIELD_KEY':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'Le nom d’un champ du formulaire dépasse la longueur maximale autorisée.',
      };
    case 'LIMIT_FIELD_VALUE':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'La valeur d’un champ du formulaire dépasse la longueur maximale autorisée.',
      };
    case 'LIMIT_FIELD_NESTING':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'Les noms de champs du formulaire sont imbriqués trop profondément.',
      };
    case 'LIMIT_FIELD_ARRAY_INDEX':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'L’indice de tableau dans un nom de champ dépasse la limite autorisée.',
      };
    case 'MISSING_FIELD_NAME':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'Le nom d’un champ de fichier est manquant dans le formulaire.',
      };
    case 'STREAM_DESTROYED':
      return {
        status: HttpStatus.BAD_REQUEST,
        message:
          'La transmission du fichier a été interrompue ou est invalide.',
      };
    case 'INVALID_FIELD_NAME':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Un nom de champ du formulaire est invalide.',
      };
    default:
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'La requête d’envoi de fichier est invalide.',
      };
  }
}

function isObjet(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

/** Décrit une exception pour la journalisation serveur sans produire « [object Object] ». */
function decrireException(valeur: unknown): string {
  if (valeur instanceof Error) {
    return valeur.stack ?? `${valeur.name}: ${valeur.message}`;
  }
  if (typeof valeur === 'string') {
    return valeur;
  }
  if (
    typeof valeur === 'number' ||
    typeof valeur === 'boolean' ||
    typeof valeur === 'bigint'
  ) {
    return String(valeur);
  }
  if (valeur === null || valeur === undefined) {
    return String(valeur);
  }
  try {
    return JSON.stringify(valeur) ?? Object.prototype.toString.call(valeur);
  } catch {
    return Object.prototype.toString.call(valeur);
  }
}

/** Extrait et normalise le message d'une HttpException Nest (string, tableau ou objet custom). */
export function normaliserHttpException(
  exception: HttpException,
): ErreurMappee {
  const status = exception.getStatus();
  const response: unknown = exception.getResponse();
  let messageBrut: unknown;
  let errorBrut: unknown;

  if (typeof response === 'string' || Array.isArray(response)) {
    messageBrut = response;
  } else if (isObjet(response)) {
    messageBrut = response.message;
    errorBrut = response.error;
  }

  let message: string | string[];
  if (Array.isArray(messageBrut)) {
    const messages = Array.from(
      new Set(
        messageBrut
          .filter(
            (m): m is string => typeof m === 'string' && m.trim().length > 0,
          )
          .map((m) => traduireMessageTechniqueHttp(m, status)),
      ),
    );
    message = messages.length > 0 ? messages : messageRepliHttp(status);
  } else if (typeof messageBrut === 'string') {
    message = traduireMessageTechniqueHttp(messageBrut, status);
  } else {
    message = messageRepliHttp(status);
  }

  const messageOriginal =
    typeof messageBrut === 'string'
      ? messageBrut
      : Array.isArray(messageBrut)
        ? messageBrut.join(' | ')
        : decrireException(response);

  return {
    status,
    message,
    errorBrut,
    detailServeur:
      status >= 500 ? `HttpException ${status}: ${messageOriginal}` : undefined,
  };
}

/** Traduit les erreurs Prisma (requêtes connues, validation, initialisation, etc.). */
export function normaliserErreurPrisma(
  exception: unknown,
): ErreurMappee | null {
  const nomConstructeur = isObjet(exception)
    ? String(
        (exception.constructor as { name?: string } | undefined)?.name ?? '',
      )
    : '';

  const estConnue =
    exception instanceof Prisma.PrismaClientKnownRequestError ||
    (isObjet(exception) &&
      nomConstructeur === 'PrismaClientKnownRequestError' &&
      typeof exception.code === 'string');

  if (estConnue) {
    const code = String((exception as { code: unknown }).code);
    const mappee = mapperCodePrisma(code);
    if (mappee) {
      return mappee;
    }
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: MESSAGE_ERREUR_INTERNE_FR,
      detailServeur: `Erreur Prisma non mappée (${code}): ${decrireException(exception)}`,
    };
  }

  if (
    exception instanceof Prisma.PrismaClientValidationError ||
    nomConstructeur === 'PrismaClientValidationError'
  ) {
    return {
      status: HttpStatus.BAD_REQUEST,
      message:
        'Les données envoyées ne correspondent pas au format attendu par le serveur.',
      detailServeur: decrireException(exception),
    };
  }

  if (
    exception instanceof Prisma.PrismaClientUnknownRequestError ||
    exception instanceof Prisma.PrismaClientInitializationError ||
    exception instanceof Prisma.PrismaClientRustPanicError ||
    nomConstructeur.startsWith('PrismaClient')
  ) {
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: MESSAGE_ERREUR_INTERNE_FR,
      detailServeur: `Erreur Prisma interne (${nomConstructeur}): ${decrireException(exception)}`,
    };
  }

  return null;
}

/** Traduit une erreur MulterError. */
export function normaliserErreurMulter(
  exception: unknown,
): ErreurMappee | null {
  if (
    exception instanceof MulterError ||
    (isObjet(exception) &&
      exception.name === 'MulterError' &&
      typeof exception.code === 'string')
  ) {
    return mapperCodeMulter(String((exception as { code: unknown }).code));
  }
  return null;
}

/**
 * Traduit les erreurs remontées par les middlewares HTTP (body-parser via `http-errors`,
 * timeout de requête, payload trop volumineux, JSON corrompu non encapsulé).
 * Ne fait jamais confiance aveuglément à `err.message` : seuls `status`/`statusCode` et `type` guident la réponse.
 */
export function normaliserErreurExterneHttp(
  exception: unknown,
): ErreurMappee | null {
  if (!isObjet(exception)) {
    return null;
  }

  const rawStatus =
    typeof exception.status === 'number'
      ? exception.status
      : typeof exception.statusCode === 'number'
        ? exception.statusCode
        : undefined;

  const type = typeof exception.type === 'string' ? exception.type : undefined;

  if (exception instanceof URIError) {
    return {
      status: HttpStatus.BAD_REQUEST,
      message: 'Un paramètre de l’URL est mal encodé ou invalide.',
    };
  }

  if (type === 'entity.parse.failed') {
    return {
      status: HttpStatus.BAD_REQUEST,
      message: MESSAGE_JSON_INVALIDE_FR,
    };
  }

  if (type === 'parameters.too.many') {
    return {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      message:
        'Trop de paramètres ont été fournis dans le corps de la requête.',
    };
  }

  if (
    type === 'entity.too.large' ||
    rawStatus === HttpStatus.PAYLOAD_TOO_LARGE
  ) {
    return {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      message: MESSAGES_HTTP_FR[HttpStatus.PAYLOAD_TOO_LARGE],
    };
  }

  if (
    type === 'charset.unsupported' ||
    type === 'encoding.unsupported' ||
    rawStatus === HttpStatus.UNSUPPORTED_MEDIA_TYPE
  ) {
    return {
      status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      message: MESSAGES_HTTP_FR[HttpStatus.UNSUPPORTED_MEDIA_TYPE],
    };
  }

  if (
    rawStatus !== undefined &&
    Number.isInteger(rawStatus) &&
    rawStatus >= 400 &&
    rawStatus < 500
  ) {
    return {
      status: rawStatus,
      message: messageRepliHttp(rawStatus),
    };
  }

  return null;
}

/**
 * Résout une exception quelconque en une erreur HTTP normalisée `{ status, message, ... }`.
 */
export function resoudreErreur(exception: unknown): ErreurMappee {
  if (exception instanceof HttpException) {
    return normaliserHttpException(exception);
  }
  return (
    normaliserErreurMulter(exception) ??
    normaliserErreurPrisma(exception) ??
    normaliserErreurExterneHttp(exception) ?? {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: MESSAGE_ERREUR_INTERNE_FR,
      detailServeur:
        exception instanceof Error
          ? `${exception.name}: ${exception.message}`
          : decrireException(exception),
    }
  );
}

export function construireCorpsErreur(
  erreur: ErreurMappee,
  path: string,
): CorpsErreurNormalise {
  return {
    statusCode: erreur.status,
    message: erreur.message,
    error: raisonHttp(erreur.status, erreur.errorBrut),
    timestamp: new Date().toISOString(),
    path,
  };
}

/**
 * Filtre d'exception global (`APP_FILTER`) garantissant une structure JSON uniforme et en français :
 * `{ statusCode, message, error, timestamp, path }` (cf. `ApiErrorResponseDto`).
 *
 * Couvre les `HttpException` métier, la validation DTO, le rate limiting (429 avec `Retry-After` préservé),
 * les erreurs Prisma, les erreurs d'upload Multer, le corps JSON invalide ou trop volumineux (body-parser),
 * les routes inconnues et les erreurs internes (500 sans fuite de stack ni de message technique).
 */
@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    // Ne pas appliquer le protocole de réponse HTTP aux contextes WebSocket / RPC.
    if (host.getType<string>() !== 'http') {
      if (host.getType<string>() === 'ws') {
        this.gererErreurWs(exception, host);
      }
      return;
    }

    const httpCtx = host.switchToHttp();
    const response = httpCtx.getResponse<{
      headersSent?: boolean;
      status: (code: number) => { json: (body: unknown) => void };
      end: () => void;
    }>();
    const request = httpCtx.getRequest<{
      originalUrl?: string;
      url?: string;
      method?: string;
    }>();

    if (response.headersSent) {
      response.end();
      return;
    }

    const path = request.originalUrl || request.url || '/';
    const erreur = resoudreErreur(exception);

    if (erreur.status >= 500) {
      const detail = erreur.detailServeur ?? exception;
      const requestId = getRequestId();
      const correlation = requestId ? ` [requête ${requestId}]` : '';
      this.logger.error(
        `[${request.method ?? 'HTTP'} ${path}]${correlation} ${erreur.status} — ${decrireException(detail)}`,
      );
    }

    response.status(erreur.status).json(construireCorpsErreur(erreur, path));
  }

  /**
   * Reproduit le comportement natif de `BaseWsExceptionFilter` pour les gateways Socket.io,
   * afin qu'un filtre global enregistré via `APP_FILTER` ne casse pas la messagerie temps réel.
   */
  private gererErreurWs(exception: unknown, host: ArgumentsHost): void {
    const client = host.switchToWs().getClient() as {
      emit: (event: string, payload: unknown) => void;
    };

    if (exception instanceof WsException) {
      const result = exception.getError();
      if (typeof result === 'string') {
        client.emit('exception', { status: 'error', message: result });
      } else if (isObjet(result) && !(result instanceof Error)) {
        client.emit('exception', result);
      } else {
        client.emit('exception', {
          status: 'error',
          message:
            typeof result === 'number'
              ? String(result)
              : 'Une erreur est survenue.',
        });
      }
      return;
    }

    this.logger.error(
      `Exception WebSocket non gérée : ${decrireException(exception)}`,
    );
    client.emit('exception', {
      status: 'error',
      message: MESSAGE_ERREUR_INTERNE_FR,
    });
  }
}
