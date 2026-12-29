import { IncomingMessage, ServerResponse } from 'http';
import express from 'express';
import { pino } from 'pino';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import {
  buildPinoHttpOptions,
  buildPinoLoggerParams,
  CHEMINS_MASQUAGE_LOGS,
  construireCheminsMasquage,
  doitIgnorerLogAutomatique,
  genererRequestIdHttp,
  MASQUE_VALEUR_SENSIBLE,
  REQUEST_ID_MAX_LONGUEUR,
  resoudreNiveauLog,
  resoudreNiveauLogHttp,
  resoudreRequestId,
  serialiserReponse,
  serialiserRequete,
} from './logging.config';

const REGEX_UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('logging.config — corrélation et journalisation structurée', () => {
  describe('resoudreRequestId', () => {
    it('reprend un identifiant entrant valide (UUID ou jeton de trace simple)', () => {
      expect(resoudreRequestId('550e8400-e29b-41d4-a716-446655440000')).toBe(
        '550e8400-e29b-41d4-a716-446655440000',
      );
      expect(resoudreRequestId('trace-2026_01:abc.42')).toBe(
        'trace-2026_01:abc.42',
      );
      expect(resoudreRequestId('  corr-123  ')).toBe('corr-123');
    });

    it('rejette les identifiants dangereux, trop longs ou invalides en générant un UUID v4', () => {
      const invalides: unknown[] = [
        undefined,
        null,
        '',
        '   ',
        12345,
        { id: 'abc' },
        'a'.repeat(REQUEST_ID_MAX_LONGUEUR + 1),
        'id avec espaces',
        'id<script>alert(1)</script>',
        "id' OR 1=1 --",
        'ligne1\r\nX-Injecte: oui',
        'caractère-accentué-é',
      ];

      for (const valeur of invalides) {
        const resultat = resoudreRequestId(valeur);
        expect(resultat).toMatch(REGEX_UUID_V4);
      }
    });

    it('accepte exactement la longueur maximale autorisée', () => {
      const max = 'x'.repeat(REQUEST_ID_MAX_LONGUEUR);
      expect(resoudreRequestId(max)).toBe(max);
    });
  });

  describe('genererRequestIdHttp', () => {
    it('pose l’en-tête X-Request-Id et retourne l’identifiant entrant valide', () => {
      const entetes: Record<string, unknown> = {};
      const req = {
        headers: { 'x-request-id': 'corr-http-1' },
      } as unknown as IncomingMessage;
      const setHeader = jest.fn((nom: string, valeur: unknown) => {
        entetes[nom] = valeur;
      });
      const res = { setHeader } as unknown as ServerResponse;

      const id = genererRequestIdHttp(req, res);
      expect(id).toBe('corr-http-1');
      expect(entetes['X-Request-Id']).toBe('corr-http-1');
      expect(setHeader).toHaveBeenCalledWith('X-Request-Id', 'corr-http-1');
    });

    it('gère un en-tête sous forme de tableau (première valeur) et remplace une valeur invalide', () => {
      const setHeader = jest.fn();
      const reqTableau = {
        headers: { 'x-request-id': ['premier-id', 'second-id'] },
      } as unknown as IncomingMessage;
      const res = { setHeader } as unknown as ServerResponse;
      expect(genererRequestIdHttp(reqTableau, res)).toBe('premier-id');

      const reqInvalide = {
        headers: { 'x-request-id': 'mauvais id !' },
      } as unknown as IncomingMessage;
      const idGenere = genererRequestIdHttp(reqInvalide, res);
      expect(idGenere).toMatch(REGEX_UUID_V4);
      expect(setHeader).toHaveBeenLastCalledWith('X-Request-Id', idGenere);
    });
  });

  describe('resoudreNiveauLog', () => {
    it('privilégie LOG_LEVEL valide (insensible à la casse et aux espaces)', () => {
      expect(resoudreNiveauLog({ LOG_LEVEL: ' debug ' })).toBe('debug');
      expect(resoudreNiveauLog({ LOG_LEVEL: 'WARN' })).toBe('warn');
      expect(resoudreNiveauLog({ LOG_LEVEL: 'silent', NODE_ENV: 'test' })).toBe(
        'silent',
      );
    });

    it('retombe sur silent en test et info hors test si LOG_LEVEL absent ou invalide', () => {
      expect(resoudreNiveauLog({ NODE_ENV: 'test' })).toBe('silent');
      expect(resoudreNiveauLog({ LOG_LEVEL: '  ', NODE_ENV: 'test' })).toBe(
        'silent',
      );
      expect(
        resoudreNiveauLog({ LOG_LEVEL: 'bizarre', NODE_ENV: 'test' }),
      ).toBe('silent');
      expect(resoudreNiveauLog({ NODE_ENV: 'production' })).toBe('info');
      expect(resoudreNiveauLog({ LOG_LEVEL: 'verbose' })).toBe('info');
      expect(resoudreNiveauLog({})).toBe('info');
    });
  });

  describe('sérialiseurs req / res', () => {
    it('ne conserve que id, method et url sans query string ni en-têtes sensibles', () => {
      const req = {
        id: 'corr-ser-1',
        method: 'POST',
        url: '/auth/login?redirect=/admin&token=secret-query',
        headers: { authorization: 'Bearer secret-jwt', cookie: 'sid=secret' },
      } as unknown as IncomingMessage;

      const serialise = serialiserRequete(req);
      expect(serialise).toEqual({
        id: 'corr-ser-1',
        method: 'POST',
        url: '/auth/login',
      });
      expect(JSON.stringify(serialise)).not.toContain('secret');
      expect(JSON.stringify(serialise)).not.toContain('Bearer');
    });

    it('gère un id non scalaire ou une url absente sans lever d’erreur', () => {
      const req = {
        id: { cle: 'valeur' },
        url: undefined,
      } as unknown as IncomingMessage;
      expect(serialiserRequete(req)).toEqual({
        id: undefined,
        url: '',
        method: undefined,
      });

      const res = { statusCode: 204 } as unknown as ServerResponse;
      expect(serialiserReponse(res)).toEqual({ statusCode: 204 });
    });
  });

  describe('resoudreNiveauLogHttp', () => {
    const req = {} as IncomingMessage;

    it('journalise les erreurs et 5xx en error, les 4xx en warn et le reste en info', () => {
      expect(
        resoudreNiveauLogHttp(req, { statusCode: 200 } as ServerResponse),
      ).toBe('info');
      expect(
        resoudreNiveauLogHttp(req, { statusCode: 201 } as ServerResponse),
      ).toBe('info');
      expect(
        resoudreNiveauLogHttp(req, { statusCode: 404 } as ServerResponse),
      ).toBe('warn');
      expect(
        resoudreNiveauLogHttp(req, { statusCode: 500 } as ServerResponse),
      ).toBe('error');
      expect(
        resoudreNiveauLogHttp(
          req,
          { statusCode: 200 } as ServerResponse,
          new Error('échec'),
        ),
      ).toBe('error');
    });
  });

  describe('doitIgnorerLogAutomatique', () => {
    it('ignore uniquement les chemins Swagger/favicon sans toucher aux routes api-mvola ou métier', () => {
      expect(doitIgnorerLogAutomatique('/api')).toBe(true);
      expect(doitIgnorerLogAutomatique('/api/')).toBe(true);
      expect(doitIgnorerLogAutomatique('/api-json')).toBe(true);
      expect(doitIgnorerLogAutomatique('/api/swagger-ui-bundle.js?v=1')).toBe(
        true,
      );
      expect(doitIgnorerLogAutomatique('/favicon.ico')).toBe(true);

      expect(doitIgnorerLogAutomatique('/api-mvola/webhook')).toBe(false);
      expect(doitIgnorerLogAutomatique('/api-orange-money/pay')).toBe(false);
      expect(doitIgnorerLogAutomatique('/auth/login')).toBe(false);
      expect(doitIgnorerLogAutomatique('/')).toBe(false);
      expect(doitIgnorerLogAutomatique(undefined)).toBe(false);
    });
  });

  describe('masquage des secrets (redact) et intégration pino-http', () => {
    it('masque les secrets à différentes profondeurs avec pino', () => {
      const lignes: Record<string, unknown>[] = [];
      const logger = pino(
        { level: 'info', redact: buildPinoHttpOptions().redact },
        { write: (chunk: string) => lignes.push(JSON.parse(chunk)) },
      );

      const secrets = [
        'mdp-niveau-0',
        'mdp-niveau-1',
        'mdp-niveau-3',
        'token-profond',
        'bearer-cache',
        'cookie-cache',
      ];
      logger.info({
        password: secrets[0],
        body: { motDePasse: secrets[1] },
        a: { b: { c: { accessToken: secrets[2] } } },
        payload: { deep: { deep2: { refreshToken: secrets[3] } } },
        headers: { authorization: secrets[4], cookie: secrets[5] },
      });

      expect(lignes).toHaveLength(1);
      const brut = JSON.stringify(lignes[0]);
      for (const secret of secrets) {
        expect(brut).not.toContain(secret);
      }
      expect(brut).toContain(MASQUE_VALEUR_SENSIBLE);
      expect(CHEMINS_MASQUAGE_LOGS).toEqual(construireCheminsMasquage());
    });

    it('produit des logs JSON structurés via pino-http avec corrélation, statut et niveau adaptés', async () => {
      const lignes: Record<string, unknown>[] = [];
      const options = buildPinoHttpOptions({
        NODE_ENV: 'test',
        LOG_LEVEL: 'info',
      });

      const app = express();
      app.use(
        pinoHttp(options, {
          write: (chunk: string) =>
            lignes.push(JSON.parse(chunk) as Record<string, unknown>),
        }),
      );
      app.get('/eleve', (req, res) => {
        res.json({ ok: true, id: req.id });
      });
      app.get('/absent', (_req, res) => {
        res.status(404).json({ ok: false });
      });

      const reponse = await request(app)
        .get('/eleve?email=secret@ecole.mg')
        .set('x-request-id', 'corr-pino-http-77');
      expect(reponse.status).toBe(200);
      expect(reponse.headers['x-request-id']).toBe('corr-pino-http-77');

      const reponse404 = await request(app).get('/absent');
      expect(reponse404.status).toBe(404);
      expect(String(reponse404.headers['x-request-id'])).toMatch(REGEX_UUID_V4);

      await new Promise((resolve) => setTimeout(resolve, 30));

      const logsCompletions = lignes.filter(
        (l) => l.msg === 'request completed',
      );
      expect(logsCompletions).toHaveLength(2);

      const logOk = logsCompletions.find((l) => l.level === 30);
      expect(logOk).toBeDefined();
      expect((logOk?.req as { id?: string; url?: string }).id).toBe(
        'corr-pino-http-77',
      );
      expect((logOk?.req as { url?: string }).url).toBe('/eleve');
      expect(JSON.stringify(logOk)).not.toContain('secret@ecole.mg');

      const logWarn = logsCompletions.find((l) => l.level === 40);
      expect(logWarn).toBeDefined();
      expect((logWarn?.res as { statusCode?: number }).statusCode).toBe(404);
    });

    it('buildPinoLoggerParams enveloppe les options pinoHttp', () => {
      const params = buildPinoLoggerParams({
        NODE_ENV: 'production',
        LOG_LEVEL: 'warn',
      });
      expect(params.pinoHttp).toMatchObject({
        level: 'warn',
      });
    });
  });
});
