import { CallHandler, ExecutionContext, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, Observable, of, throwError } from 'rxjs';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  AuditLogInterceptor,
  SKIP_AUDIT_LOG_KEY,
} from './audit-log.interceptor';
import { VALEUR_MASQUEE_AUDIT } from './audit-log.utils';

const USER_UUID = '550e8400-e29b-41d4-a716-446655440000';
const ENTITE_UUID = '660e8400-e29b-41d4-a716-446655440001';
const AUTRE_UUID = '770e8400-e29b-41d4-a716-446655440002';

const handlerParDefaut = (): null => null;

class EleveController {}

class ControleurAvecExclusion {}

class ControleurEntierementExclu {}
Reflect.defineMetadata(SKIP_AUDIT_LOG_KEY, true, ControleurEntierementExclu);

const handlerIgnore = (): null => null;
Reflect.defineMetadata(SKIP_AUDIT_LOG_KEY, true, handlerIgnore);

const handlerNormal = (): null => null;

class AuthController {
  login() {
    return null;
  }
}

interface OptionsContexte {
  type?: string;
  method?: string;
  originalUrl?: string;
  url?: string;
  body?: unknown;
  query?: Record<string, unknown>;
  params?: Record<string, unknown>;
  ip?: string;
  socketIp?: string;
  user?: unknown;
  statusCodeInitial?: number;
  routePath?: unknown;
  classe?: unknown;
  handler?: (...args: unknown[]) => unknown;
}

function creerContexte(opts: OptionsContexte = {}) {
  const response = {
    statusCode: opts.statusCodeInitial ?? 201,
  };
  const request: Record<string, unknown> = {
    method: opts.method ?? 'POST',
    originalUrl: opts.originalUrl ?? '/eleve',
    url: opts.url ?? opts.originalUrl ?? '/eleve',
    params: opts.params ?? {},
    query: opts.query ?? {},
    ip: opts.ip,
    socket: opts.socketIp ? { remoteAddress: opts.socketIp } : undefined,
    user: opts.user,
    route: opts.routePath !== undefined ? { path: opts.routePath } : undefined,
  };
  if (opts.body !== undefined) {
    request.body = opts.body;
  }

  const handlerFn = opts.handler ?? handlerParDefaut;
  const classe = opts.classe ?? EleveController;

  const context = {
    getType: () => opts.type ?? 'http',
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
    getHandler: () => handlerFn,
    getClass: () => classe,
  } as unknown as ExecutionContext;

  return { context, request, response };
}

function creerNext(valeur: unknown) {
  const handleMock = jest.fn((): Observable<unknown> => of(valeur));
  const next = { handle: handleMock } as unknown as CallHandler;
  return { next, handleMock };
}

describe('AuditLogInterceptor', () => {
  let prisma: {
    utilisateur: { findUnique: jest.Mock };
    auditLog: { create: jest.Mock };
  };
  let interceptor: AuditLogInterceptor;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    prisma = {
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({ id: USER_UUID }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: AUTRE_UUID }),
      },
    };
    interceptor = new AuditLogInterceptor(
      prisma as unknown as PrismaService,
      new Reflector(),
    );
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  describe('filtrage des requêtes interceptées', () => {
    it.each(['GET', 'HEAD', 'OPTIONS'])(
      'ignore les méthodes non mutantes (%s)',
      async (method) => {
        const { context } = creerContexte({ method });
        const handle = jest.fn().mockReturnValue(of({ ok: true }));
        const res = await firstValueFrom(
          interceptor.intercept(context, { handle } as unknown as CallHandler),
        );
        expect(res).toEqual({ ok: true });
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
        expect(handle).toHaveBeenCalledTimes(1);
      },
    );

    it('ignore les contextes non HTTP (WebSocket, RPC)', async () => {
      for (const type of ['ws', 'rpc']) {
        const { context } = creerContexte({ type, method: 'POST' });
        const res = await firstValueFrom(
          interceptor.intercept(context, creerNext({ ok: 1 }).next),
        );
        expect(res).toEqual({ ok: 1 });
      }
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('exclut /audit-log et ses sous-routes pour éviter les boucles et doublons', async () => {
      for (const url of [
        '/audit-log',
        '/audit-log/',
        '/audit-log/550e8400-e29b-41d4-a716-446655440000',
        '/audit-log?entite=Eleve',
      ]) {
        const { context } = creerContexte({
          method: 'POST',
          originalUrl: url,
          url,
        });
        await firstValueFrom(
          interceptor.intercept(context, creerNext({ id: ENTITE_UUID }).next),
        );
      }
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('respecte @SkipAuditLog() sur la méthode ou sur la classe via Reflector', async () => {
      const { context: ctxMethode } = creerContexte({
        classe: ControleurAvecExclusion,
        handler: handlerIgnore,
      });
      await firstValueFrom(
        interceptor.intercept(ctxMethode, creerNext({ id: ENTITE_UUID }).next),
      );

      const { context: ctxClasse } = creerContexte({
        classe: ControleurEntierementExclu,
        handler: handlerNormal,
      });
      await firstValueFrom(
        interceptor.intercept(ctxClasse, creerNext({ id: ENTITE_UUID }).next),
      );

      expect(prisma.auditLog.create).not.toHaveBeenCalled();

      const { context: ctxNormal } = creerContexte({
        classe: ControleurAvecExclusion,
        handler: handlerNormal,
        user: { sub: USER_UUID },
      });
      await firstValueFrom(
        interceptor.intercept(ctxNormal, creerNext({ id: ENTITE_UUID }).next),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      expect(SKIP_AUDIT_LOG_KEY).toBe('skipAuditLog');
    });

    it('ne trace pas les réponses dont le statut final est hors 2xx', async () => {
      for (const code of [199, 301, 400, 422, 500]) {
        const { context, response } = creerContexte({
          method: 'POST',
          statusCodeInitial: 201,
          user: { sub: USER_UUID },
        });
        const handle = jest.fn().mockImplementation(() => {
          response.statusCode = code;
          return of({ id: ENTITE_UUID });
        });
        const res = await firstValueFrom(
          interceptor.intercept(context, { handle } as unknown as CallHandler),
        );
        expect(res).toEqual({ id: ENTITE_UUID });
      }
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('ne trace pas les erreurs métier et propage l’erreur d’origine inchangée', async () => {
      const erreurMetier = new Error('Conflit métier');
      const handle = jest.fn().mockReturnValue(throwError(() => erreurMetier));
      const { context } = creerContexte({
        method: 'POST',
        user: { sub: USER_UUID },
      });

      await expect(
        firstValueFrom(
          interceptor.intercept(context, { handle } as unknown as CallHandler),
        ),
      ).rejects.toBe(erreurMetier);

      expect(prisma.auditLog.create).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('construction et persistance de l’entrée d’audit', () => {
    it('trace un POST réussi en liant l’utilisateur connecté, l’entité créée et l’IP sans fuite de secret', async () => {
      const reponseMetier = {
        id: ENTITE_UUID,
        nom: 'Sixième B',
        accessToken: 'jwt-ne-doit-pas-etre-persiste',
      };
      const corps = {
        nom: 'Sixième B',
        motDePasse: 'motdepasse-en-clair-123',
        access_token: 'token-corps-secret',
      };
      const { context, request } = creerContexte({
        method: 'POST',
        originalUrl: '/eleve?source=test',
        body: corps,
        user: { sub: USER_UUID },
        ip: '192.168.1.40',
        routePath: '/eleve',
      });
      const { next, handleMock } = creerNext(reponseMetier);

      const emis = await firstValueFrom(interceptor.intercept(context, next));

      expect(emis).toBe(reponseMetier);
      expect(handleMock).toHaveBeenCalledTimes(1);
      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);

      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data).toMatchObject({
        action: 'POST /eleve',
        entite: 'Eleve',
        utilisateurId: USER_UUID,
        entiteId: ENTITE_UUID,
        ipAdresse: '192.168.1.40',
      });
      expect(appel.data.nouvelleValeur).toEqual({
        nom: 'Sixième B',
        motDePasse: VALEUR_MASQUEE_AUDIT,
        access_token: VALEUR_MASQUEE_AUDIT,
      });

      const serialise = JSON.stringify(appel.data);
      expect(serialise).not.toContain('motdepasse-en-clair-123');
      expect(serialise).not.toContain('token-corps-secret');
      expect(serialise).not.toContain('jwt-ne-doit-pas-etre-persiste');
      expect(serialise).not.toContain('source=test');

      // Le corps de la requête original n'est pas muté
      expect(request.body).toEqual(corps);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('retombe sur l’utilisateur retourné dans la réponse (login / register public)', async () => {
      prisma.utilisateur.findUnique.mockResolvedValueOnce({ id: ENTITE_UUID });
      const reponseLogin = {
        accessToken: 'jwt-login-super-secret',
        utilisateur: { id: ENTITE_UUID, email: 'a@ecole.mg' },
      };
      const { context } = creerContexte({
        method: 'POST',
        originalUrl: '/auth/login',
        body: { email: 'a@ecole.mg', motDePasse: 'mdp-login' },
        user: undefined,
        ip: undefined,
        socketIp: '::1',
        classe: AuthController,
      });

      await firstValueFrom(
        interceptor.intercept(context, creerNext(reponseLogin).next),
      );

      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBe(ENTITE_UUID);
      expect(appel.data.entiteId).toBe(ENTITE_UUID);
      expect(appel.data.entite).toBe('Auth');
      expect(appel.data.action).toBe('POST /auth/login');
      expect(appel.data.ipAdresse).toBe('::1');
      expect(JSON.stringify(appel.data)).not.toContain(
        'jwt-login-super-secret',
      );
      expect(JSON.stringify(appel.data)).not.toContain('mdp-login');
    });

    it('met utilisateurId à null si le sub du JWT n’existe pas en base (évite P2003)', async () => {
      prisma.utilisateur.findUnique.mockResolvedValueOnce(null);
      const { context } = creerContexte({
        method: 'DELETE',
        originalUrl: `/eleve/${ENTITE_UUID}`,
        params: { id: ENTITE_UUID },
        user: { sub: USER_UUID },
      });

      const res = await firstValueFrom(
        interceptor.intercept(context, creerNext({ supprime: true }).next),
      );
      expect(res).toEqual({ supprime: true });

      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBeNull();
      expect(appel.data.entiteId).toBe(ENTITE_UUID);
      expect(appel.data.nouvelleValeur).toEqual({
        methode: 'DELETE',
        params: { id: ENTITE_UUID },
      });
    });

    it('ne cherche pas en base un sub non UUID et met utilisateurId et entiteId à null sans UUID valide', async () => {
      const { context } = creerContexte({
        method: 'PATCH',
        originalUrl: '/eleve/brouillon',
        params: { id: 'brouillon' },
        user: { sub: 'pas-un-uuid' },
      });

      await firstValueFrom(
        interceptor.intercept(context, creerNext('chaine-retournee').next),
      );

      expect(prisma.utilisateur.findUnique).not.toHaveBeenCalled();
      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBeNull();
      expect(appel.data.entiteId).toBeNull();
      expect(appel.data.entite).toBe('Eleve');
      expect(appel.data.ipAdresse).toBeNull();
    });

    it('priorise params.id UUID valide sur resultat.id et borne les champs varchar', async () => {
      const { context } = creerContexte({
        method: 'PUT',
        originalUrl: '/x'.repeat(100),
        params: { id: USER_UUID },
        user: { sub: USER_UUID },
        ip: 'a'.repeat(80),
        routePath: 123,
      });

      await firstValueFrom(
        interceptor.intercept(context, creerNext({ id: ENTITE_UUID }).next),
      );

      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.entiteId).toBe(USER_UUID);
      expect(typeof appel.data.action).toBe('string');
      expect((appel.data.action as string).startsWith('PUT /x')).toBe(true);
      expect((appel.data.action as string).length).toBe(100);
      expect(appel.data.ipAdresse).toHaveLength(45);
    });
  });

  describe('résilience de l’écriture d’audit', () => {
    it('ne fait jamais échouer la réponse métier si auditLog.create rejette avec une Error', async () => {
      prisma.auditLog.create.mockRejectedValueOnce(
        new Error('connexion PostgreSQL perdue'),
      );
      const reponseMetier = { id: ENTITE_UUID, nom: 'OK' };
      const { context } = creerContexte({
        method: 'POST',
        user: { sub: USER_UUID },
      });

      const emis = await firstValueFrom(
        interceptor.intercept(context, creerNext(reponseMetier).next),
      );

      expect(emis).toBe(reponseMetier);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0][0])).toContain(
        'connexion PostgreSQL perdue',
      );
      expect(String(warnSpy.mock.calls[0][0])).toContain('POST /eleve');
    });

    it('ne fait jamais échouer la réponse métier si une valeur non-Error est levée', async () => {
      prisma.utilisateur.findUnique.mockRejectedValueOnce('panne textuelle');
      const { context } = creerContexte({
        method: 'POST',
        user: { sub: USER_UUID },
      });

      const res = await firstValueFrom(
        interceptor.intercept(context, creerNext({ ok: true }).next),
      );

      expect(res).toEqual({ ok: true });
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0][0])).toContain(
        'erreur non identifiée',
      );
    });
  });
});
