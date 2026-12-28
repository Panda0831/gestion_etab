import type { HelmetOptions } from 'helmet';
import { EnvLike } from './cors-options';

/**
 * Options Helmet compatibles avec l'API NestJS et Swagger UI (servi sous `/api`) :
 * - Swagger UI injecte un script d'initialisation inline, des styles inline et des images `data:`/`https:` ;
 * - `upgradeInsecureRequests` est désactivé : Swagger charge ses bundles en relatif et reste utilisable
 *   aussi bien en HTTPS (derrière reverse proxy TLS) qu'en HTTP sur le réseau local ;
 * - `Strict-Transport-Security` est activé uniquement en production ;
 * - `Cross-Origin-Resource-Policy: cross-origin` et COEP désactivé pour ne pas bloquer les médias MinIO externes ;
 * - en-têtes cohérents avec ceux du frontend Nginx (`X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `nosniff`).
 */
export function buildHelmetOptions(env: EnvLike = process.env): HelmetOptions {
  const isProduction = (env.NODE_ENV ?? 'development') === 'production';

  return {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: isProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: { action: 'sameorigin' },
    noSniff: true,
    hidePoweredBy: true,
  };
}
