import { randomUUID } from 'crypto';
import { IncomingMessage, ServerResponse } from 'http';
import { Params } from 'nestjs-pino';
import { LevelWithSilent } from 'pino';
import { Options } from 'pino-http';
import { EnvLike } from '../security/cors-options';

export const EN_TETE_REQUEST_ID = 'X-Request-Id';
export const REQUEST_ID_MAX_LONGUEUR = 128;
export const MASQUE_VALEUR_SENSIBLE = '[REDACTED]';

/** Caractères sûrs pour un identifiant de corrélation (UUID, traceparent, identifiant client simple). */
const REGEX_REQUEST_ID_SURE = /^[A-Za-z0-9._:-]+$/;

export const NIVEAUX_LOG_AUTORISES: readonly LevelWithSilent[] = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
];

const CLES_SENSIBLES = [
  'motDePasse',
  'motDePasseActuel',
  'nouveauMotDePasse',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'jwtSecret',
];

const PROFONDEUR_MASQUAGE_MAX = 6;

/**
 * Construit les chemins `redact` de Pino masquant les secrets à tous les niveaux
 * d'imbrication raisonnables (0 à 6 niveaux) ainsi que les en-têtes sensibles.
 */
export function construireCheminsMasquage(): string[] {
  const chemins = new Set<string>([
    'req.headers.authorization',
    'req.headers.cookie',
    'headers.authorization',
    'headers.cookie',
  ]);

  for (const cle of CLES_SENSIBLES) {
    for (
      let profondeur = 0;
      profondeur <= PROFONDEUR_MASQUAGE_MAX;
      profondeur++
    ) {
      const prefixe =
        profondeur === 0 ? '' : `${Array(profondeur).fill('*').join('.')}.`;
      chemins.add(`${prefixe}${cle}`);
    }
  }

  return Array.from(chemins);
}

export const CHEMINS_MASQUAGE_LOGS: readonly string[] =
  construireCheminsMasquage();

/**
 * Résout le niveau de log Pino : `LOG_LEVEL` valide prioritaire, sinon `silent` en test
 * (pour ne pas polluer la sortie Jest) et `info` dans les autres environnements.
 */
export function resoudreNiveauLog(env: EnvLike = process.env): LevelWithSilent {
  const brut = env.LOG_LEVEL?.trim().toLowerCase();
  if (brut && (NIVEAUX_LOG_AUTORISES as readonly string[]).includes(brut)) {
    return brut as LevelWithSilent;
  }
  return (env.NODE_ENV ?? 'development') === 'test' ? 'silent' : 'info';
}

/**
 * Valide l'en-tête `x-request-id` fourni par le client : seuls les identifiants courts
 * (1 à 128 caractères alphanumériques, `.`, `_`, `:`, `-`) sont repris afin d'éviter
 * l'injection de log ou de faux identifiants. Sinon, un UUID v4 aléatoire est généré.
 */
export function resoudreRequestId(brut: unknown): string {
  if (typeof brut === 'string') {
    const valeur = brut.trim();
    if (
      valeur.length >= 1 &&
      valeur.length <= REQUEST_ID_MAX_LONGUEUR &&
      REGEX_REQUEST_ID_SURE.test(valeur)
    ) {
      return valeur;
    }
  }
  return randomUUID();
}

/** `genReqId` de `pino-http` : génère/reprend l'identifiant et pose l'en-tête `X-Request-Id`. */
export function genererRequestIdHttp(
  req: IncomingMessage,
  res: ServerResponse,
): string {
  const entrant = req.headers?.['x-request-id'];
  const premiereValeur = Array.isArray(entrant) ? entrant[0] : entrant;
  const id = resoudreRequestId(premiereValeur);
  res.setHeader(EN_TETE_REQUEST_ID, id);
  return id;
}

/** Sérialiseur minimal de requête : ne journalise ni en-têtes ni paramètres de requête sensibles. */
export function serialiserRequete(req: IncomingMessage) {
  return {
    id:
      typeof req.id === 'string' || typeof req.id === 'number'
        ? req.id
        : undefined,
    method: req.method,
    url: (req.url ?? '').split('?')[0],
  };
}

export function serialiserReponse(res: ServerResponse) {
  return { statusCode: res.statusCode };
}

/** Niveau de log HTTP : 5xx/erreur → `error`, 4xx → `warn`, sinon `info`. */
export function resoudreNiveauLogHttp(
  _req: IncomingMessage,
  res: ServerResponse,
  err?: Error,
): LevelWithSilent {
  if (err || res.statusCode >= 500) return 'error';
  if (res.statusCode >= 400) return 'warn';
  return 'info';
}

/** Exclut les assets de l'interface Swagger (`/api`, `/api/...`, `/api-json`) des logs automatiques. */
export function doitIgnorerLogAutomatique(url?: string): boolean {
  const chemin = (url ?? '').split('?')[0];
  return (
    chemin === '/api' ||
    chemin === '/api/' ||
    chemin === '/api-json' ||
    chemin === '/favicon.ico' ||
    chemin.startsWith('/api/')
  );
}

/** Options `pino-http` de l'application (format JSON structuré, corrélation, masquage des secrets). */
export function buildPinoHttpOptions(env: EnvLike = process.env): Options {
  return {
    level: resoudreNiveauLog(env),
    genReqId: genererRequestIdHttp,
    quietReqLogger: true,
    redact: {
      paths: [...CHEMINS_MASQUAGE_LOGS],
      censor: MASQUE_VALEUR_SENSIBLE,
    },
    serializers: {
      req: serialiserRequete,
      res: serialiserReponse,
    },
    customLogLevel: resoudreNiveauLogHttp,
    autoLogging: {
      ignore: (req: IncomingMessage) => doitIgnorerLogAutomatique(req.url),
    },
  };
}

/** Paramètres du module `LoggerModule` (`nestjs-pino`). */
export function buildPinoLoggerParams(env: EnvLike = process.env): Params {
  return {
    pinoHttp: buildPinoHttpOptions(env),
  };
}
