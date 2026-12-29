import { NextFunction, Request, Response } from 'express';
import { RequestContextMiddleware } from './request-context.middleware';
import { executerAvecContexteRequete, getRequestId } from './request-context';

const REGEX_UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('Contexte de requête (AsyncLocalStorage) et RequestContextMiddleware', () => {
  it('retourne undefined hors contexte de requête', () => {
    expect(getRequestId()).toBeUndefined();
    executerAvecContexteRequete('req-sync', () => {
      expect(getRequestId()).toBe('req-sync');
    });
    expect(getRequestId()).toBeUndefined();
  });

  it('propage requestId à travers les continuations asynchrones et isole les requêtes concurrentes', async () => {
    const resultats = await Promise.all([
      executerAvecContexteRequete('req-A', async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        const apresTimeout = getRequestId();
        await Promise.resolve();
        return [apresTimeout, getRequestId()];
      }),
      executerAvecContexteRequete('req-B', async () => {
        await Promise.resolve();
        await new Promise((resolve) => setTimeout(resolve, 5));
        return [getRequestId()];
      }),
    ]);

    expect(resultats[0]).toEqual(['req-A', 'req-A']);
    expect(resultats[1]).toEqual(['req-B']);
    expect(getRequestId()).toBeUndefined();
  });

  it('imbrique deux contextes en restaurant le contexte parent à la sortie', () => {
    executerAvecContexteRequete('parent', () => {
      expect(getRequestId()).toBe('parent');
      executerAvecContexteRequete('enfant', () => {
        expect(getRequestId()).toBe('enfant');
      });
      expect(getRequestId()).toBe('parent');
    });
    expect(getRequestId()).toBeUndefined();
  });

  describe('RequestContextMiddleware.use', () => {
    const middleware = new RequestContextMiddleware();

    function creerMocks(
      reqInit: Record<string, unknown>,
      enTetesInitiaux: Record<string, unknown> = {},
    ) {
      const entetes: Record<string, unknown> = { ...enTetesInitiaux };
      const req = { ...reqInit } as unknown as Request;
      const res = {
        setHeader: jest.fn((nom: string, valeur: unknown) => {
          entetes[nom] = valeur;
        }),
        getHeader: jest.fn((nom: string) => entetes[nom]),
      } as unknown as Response;
      return { req, res, entetes };
    }

    it('réutilise req.id posé par pino-http sans le modifier et alimente le contexte', async () => {
      const { req, res, entetes } = creerMocks(
        { id: 'id-pino-42', headers: {} },
        { 'X-Request-Id': 'id-pino-42' },
      );
      let idDansNext: string | undefined;
      let idApresAwait: string | undefined;
      let termine = false;

      const next: NextFunction = () => {
        idDansNext = getRequestId();
        void Promise.resolve().then(() => {
          idApresAwait = getRequestId();
          termine = true;
        });
      };

      middleware.use(req, res, next);
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(idDansNext).toBe('id-pino-42');
      expect(idApresAwait).toBe('id-pino-42');
      expect(termine).toBe(true);
      expect(req.id).toBe('id-pino-42');
      expect(entetes['X-Request-Id']).toBe('id-pino-42');
      expect(getRequestId()).toBeUndefined();
    });

    it('définit req.id et X-Request-Id depuis un en-tête client valide si pino n’est pas encore passé', () => {
      const { req, res, entetes } = creerMocks({
        headers: { 'x-request-id': 'client-trace-99' },
      });
      let idDansNext: string | undefined;

      middleware.use(req, res, () => {
        idDansNext = getRequestId();
      });

      expect(idDansNext).toBe('client-trace-99');
      expect(req.id).toBe('client-trace-99');
      expect(entetes['X-Request-Id']).toBe('client-trace-99');
    });

    it('remplace un en-tête client non sûr par un UUID et gère un tableau de valeurs', () => {
      const unsafe = creerMocks({ headers: { 'x-request-id': 'pas sûr !' } });
      middleware.use(unsafe.req, unsafe.res, jest.fn());
      expect(unsafe.req.id).toMatch(REGEX_UUID_V4);
      expect(unsafe.entetes['X-Request-Id']).toBe(unsafe.req.id);

      const tableau = creerMocks({
        headers: { 'x-request-id': ['premier-corr', 'second-corr'] },
      });
      middleware.use(tableau.req, tableau.res, jest.fn());
      expect(tableau.req.id).toBe('premier-corr');
      expect(tableau.entetes['X-Request-Id']).toBe('premier-corr');
    });
  });
});
