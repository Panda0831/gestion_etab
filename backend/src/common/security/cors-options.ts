import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

export type EnvLike = Record<string, string | undefined>;

/** Origines locales utilisées par Vite (serveur de développement et vite preview). */
export const DEV_CORS_ORIGINS: readonly string[] = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

/**
 * Découpe une liste d'origines séparées par des virgules en nettoyant espaces et slash final
 * (l'en-tête HTTP Origin ne comporte jamais de slash final).
 */
export function parseOrigins(raw?: string | null): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter((item) => item.length > 0);
}

/**
 * Résout les origines CORS autorisées selon l'environnement :
 * 1. `CORS_ORIGIN` (liste séparée par des virgules) si renseignée — `*` autorise toutes les origines (sans credentials) ;
 * 2. hors production : origines locales Vite + `APP_URL` éventuelle ;
 * 3. en production sans `CORS_ORIGIN` : origines de `APP_URL` uniquement, ou liste vide `[]` (même origine uniquement).
 *
 * Remarque de sécurité : la bibliothèque `cors` interprète une valeur falsy (`false`, `''`) comme `*`.
 * Il faut impérativement passer un tableau vide `[]` pour ne renvoyer aucun en-tête `Access-Control-Allow-Origin`.
 */
export function buildCorsOrigins(env: EnvLike = process.env): string[] | '*' {
  const explicit = parseOrigins(env.CORS_ORIGIN);
  if (explicit.includes('*')) {
    return '*';
  }
  if (explicit.length > 0) {
    return explicit;
  }

  const appUrlOrigins = parseOrigins(env.APP_URL);
  if ((env.NODE_ENV ?? 'development') === 'production') {
    return appUrlOrigins;
  }

  const devOrigins = new Set<string>([...DEV_CORS_ORIGINS, ...appUrlOrigins]);
  return Array.from(devOrigins);
}

export function buildCorsOptions(env: EnvLike = process.env): CorsOptions {
  const origin = buildCorsOrigins(env);

  return {
    origin,
    credentials: origin !== '*',
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'X-Request-Id',
    ],
    exposedHeaders: [
      'Content-Disposition',
      'Content-Length',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'Retry-After',
      'X-Request-Id',
    ],
    maxAge: 600,
  };
}
