import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModuleOptions } from '@nestjs/throttler';
import helmet from 'helmet';
import { buildCorsOptions, EnvLike } from './cors-options';
import { buildHelmetOptions } from './helmet-options';

export const THROTTLE_ERROR_MESSAGE =
  'Trop de requêtes effectuées, veuillez patienter avant de réessayer.';

export const DEFAULT_THROTTLE_TTL_MS = 60_000;
export const DEFAULT_THROTTLE_LIMIT = 100;
export const DEFAULT_AUTH_THROTTLE_TTL_MS = 60_000;
export const DEFAULT_AUTH_THROTTLE_LIMIT = 20;

/** Parse un entier strictement positif avec repli sur une valeur par défaut. */
export function parsePositiveInt(
  value: string | undefined,
  fallback: number,
): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Configuration de `@nestjs/throttler` :
 * - compteurs en mémoire par IP normalisée et par route (`generateKey` inclut classe + méthode) ;
 * - `skipIf` ignore les contextes non HTTP (WebSocket messagerie, tâches planifiées) pour ne pas bloquer les handlers Socket.io ;
 * - message d'erreur HTTP 429 en français.
 */
export function buildThrottlerModuleOptions(
  env: EnvLike = process.env,
): ThrottlerModuleOptions {
  const ttl = parsePositiveInt(env.THROTTLE_TTL_MS, DEFAULT_THROTTLE_TTL_MS);
  const limit = parsePositiveInt(env.THROTTLE_LIMIT, DEFAULT_THROTTLE_LIMIT);

  return {
    throttlers: [{ name: 'default', ttl, limit }],
    errorMessage: THROTTLE_ERROR_MESSAGE,
    skipIf: (context) => context.getType<string>() !== 'http',
  };
}

/**
 * Limites anti-force-brute appliquées via `@Throttle(...)` sur les routes publiques d'authentification
 * (`/auth/login`, `/auth/token`, `/auth/register`).
 */
export function buildAuthThrottleOptions(env: EnvLike = process.env): {
  default: { ttl: number; limit: number };
} {
  return {
    default: {
      ttl: parsePositiveInt(
        env.AUTH_THROTTLE_TTL_MS,
        DEFAULT_AUTH_THROTTLE_TTL_MS,
      ),
      limit: parsePositiveInt(
        env.AUTH_THROTTLE_LIMIT,
        DEFAULT_AUTH_THROTTLE_LIMIT,
      ),
    },
  };
}

/**
 * Résolution de `trust proxy` Express : nécessaire derrière le reverse proxy Nginx en production
 * pour que `req.ip` (utilisé par ThrottlerGuard) soit l'IP réelle du client et non celle du proxy.
 * - par défaut : `1` en production, `false` hors production ;
 * - `TRUST_PROXY` accepte `true`/`false`, un nombre de sauts (`1`, `2`) ou une liste d'adresses (`loopback,...`).
 */
export function resolveTrustProxy(
  env: EnvLike = process.env,
): boolean | number | string {
  const raw = env.TRUST_PROXY;
  if (raw === undefined || raw.trim() === '') {
    return (env.NODE_ENV ?? 'development') === 'production' ? 1 : false;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') return 1;
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return raw.trim();
}

/** Adapte `ConfigService` (qui inclut `.env` chargé par ConfigModule) en dictionnaire lisible par nos fonctions pures. */
export function configServiceToEnv(config: ConfigService): EnvLike {
  return new Proxy(
    {},
    {
      get: (_target, prop: string | symbol) =>
        typeof prop === 'string' ? config.get<string>(prop) : undefined,
    },
  ) as EnvLike;
}

/**
 * Applique les protections HTTP (en-têtes Helmet, CORS par environnement et trust proxy Express).
 * Appelé depuis `main.ts` et depuis les suites de tests e2e (qui n'exécutent pas `main.ts`).
 */
export function configureSecuriteHttp(
  app: INestApplication,
  env?: EnvLike,
): void {
  let resolvedEnv = env;
  if (!resolvedEnv) {
    try {
      resolvedEnv = configServiceToEnv(app.get(ConfigService));
    } catch {
      resolvedEnv = process.env;
    }
  }

  const httpInstance = app.getHttpAdapter().getInstance() as unknown as {
    set?: (setting: string, value: unknown) => void;
  };
  if (typeof httpInstance.set === 'function') {
    httpInstance.set('trust proxy', resolveTrustProxy(resolvedEnv));
  }

  app.use(helmet(buildHelmetOptions(resolvedEnv)));
  app.enableCors(buildCorsOptions(resolvedEnv));
}
