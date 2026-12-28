import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { setupSwagger } from '../src/swagger.config';
import { configureSecuriteHttp } from '../src/common/security/security-config';
import {
  buildAuthThrottleOptions,
  DEFAULT_THROTTLE_LIMIT,
  THROTTLE_ERROR_MESSAGE,
} from '../src/common/security/security-config';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

const authLimit = buildAuthThrottleOptions().default.limit;

describe('Middlewares de sécurité (e2e)', () => {
  describe('Production avec CORS_ORIGIN restreinte et Swagger UI', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleFixture.createNestApplication();
      configureSecuriteHttp(app, {
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://ecole-autorisee.mg, https://portail.mg',
        APP_URL: 'https://ecole-autorisee.mg',
      });
      app.useGlobalPipes(buildValidationPipe());
      setupSwagger(app);
      await app.init();
    });

    afterAll(async () => {
      await app?.close();
    });

    it('pose les en-têtes de sécurité Helmet (nosniff, SAMEORIGIN, HSTS, CSP) et masque X-Powered-By', async () => {
      const res = await request(app.getHttpServer()).get('/api').expect(200);

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(res.headers['referrer-policy']).toBe(
        'strict-origin-when-cross-origin',
      );
      expect(res.headers['strict-transport-security']).toContain(
        'max-age=15552000',
      );
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(res.headers['content-security-policy']).toContain(
        "script-src 'self' 'unsafe-inline'",
      );
    });

    it('sert Swagger UI (/api) en 200 sans être bloqué par la politique CSP', async () => {
      const res = await request(app.getHttpServer()).get('/api').expect(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text.toLowerCase()).toContain('swagger');
      expect(res.headers['content-security-policy']).not.toContain(
        'upgrade-insecure-requests',
      );
    });

    it('CORS : accepte le preflight d’une origine autorisée avec credentials', async () => {
      const res = await request(app.getHttpServer())
        .options('/auth/login')
        .set('Origin', 'https://ecole-autorisee.mg')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,authorization')
        .expect(204);

      expect(res.headers['access-control-allow-origin']).toBe(
        'https://ecole-autorisee.mg',
      );
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['access-control-allow-methods']).toContain('POST');
    });

    it('CORS : n’émet aucun Access-Control-Allow-Origin pour une origine non autorisée', async () => {
      const preflight = await request(app.getHttpServer())
        .options('/auth/login')
        .set('Origin', 'https://origine-pirate.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(preflight.headers['access-control-allow-origin']).toBeUndefined();

      const requete = await request(app.getHttpServer())
        .get('/')
        .set('Origin', 'https://origine-pirate.example');
      expect(requete.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('applique le rate limiting global avec en-têtes X-RateLimit-*', async () => {
      const res = await request(app.getHttpServer()).get('/').expect(401); // JwtAuthGuard intervient après ThrottlerGuard

      expect(res.headers['x-ratelimit-limit']).toBe(
        String(DEFAULT_THROTTLE_LIMIT),
      );
      expect(res.headers['x-ratelimit-remaining']).toBeDefined();
    });

    it('rate limiting renforcé : dépassement sur /auth/token → 429 en français + Retry-After, isolé par route', async () => {
      for (let i = 1; i <= authLimit; i++) {
        const res = await request(app.getHttpServer())
          .post('/auth/token')
          .send({})
          .expect(400); // corps invalide rejeté par ValidationPipe (le compteur a déjà été incrémenté)
        if (i === authLimit) {
          expect(res.headers['x-ratelimit-remaining']).toBe('0');
        }
      }

      const blocked = await request(app.getHttpServer())
        .post('/auth/token')
        .send({})
        .expect(429);

      expect(Object.keys(blocked.body).sort()).toEqual([
        'error',
        'message',
        'path',
        'statusCode',
        'timestamp',
      ]);
      expect(blocked.body.statusCode).toBe(429);
      expect(blocked.body.message).toBe(THROTTLE_ERROR_MESSAGE);
      expect(blocked.body.error).toBe('Too Many Requests');
      expect(blocked.body.path).toBe('/auth/token');
      expect(new Date(blocked.body.timestamp).toISOString()).toBe(
        blocked.body.timestamp,
      );
      expect(blocked.headers['retry-after']).toBeDefined();

      // Le compteur est isolé par route : une autre route reste accessible normalement
      await request(app.getHttpServer()).get('/').expect(401);
    });
  });

  describe('Production stricte sans CORS_ORIGIN ni APP_URL (même origine uniquement)', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleFixture.createNestApplication();
      configureSecuriteHttp(app, { NODE_ENV: 'production' });
      app.useGlobalPipes(buildValidationPipe());
      await app.init();
    });

    afterAll(async () => {
      await app?.close();
    });

    it('n’autorise aucune origine cross-origin (même localhost:5173 n’est pas reflété en *)', async () => {
      const res = await request(app.getHttpServer())
        .options('/auth/login')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'POST');

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
      expect(res.headers['access-control-allow-origin']).not.toBe('*');
    });
  });
});
