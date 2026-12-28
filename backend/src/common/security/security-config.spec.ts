import { ExecutionContext, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModuleOptions, ThrottlerOptions } from '@nestjs/throttler';
import {
  buildAuthThrottleOptions,
  buildThrottlerModuleOptions,
  configServiceToEnv,
  configureSecuriteHttp,
  DEFAULT_AUTH_THROTTLE_LIMIT,
  DEFAULT_AUTH_THROTTLE_TTL_MS,
  DEFAULT_THROTTLE_LIMIT,
  DEFAULT_THROTTLE_TTL_MS,
  parsePositiveInt,
  resolveTrustProxy,
  THROTTLE_ERROR_MESSAGE,
} from './security-config';

type ThrottlerObjectOptions = Exclude<
  ThrottlerModuleOptions,
  ThrottlerOptions[]
>;

describe('Configuration du throttling et middlewares HTTP', () => {
  describe('parsePositiveInt', () => {
    it('retourne un entier positif valide', () => {
      expect(parsePositiveInt('250', 100)).toBe(250);
    });

    it('retombe sur la valeur par défaut pour vide, négatif, décimal ou non numérique', () => {
      expect(parsePositiveInt(undefined, 42)).toBe(42);
      expect(parsePositiveInt('', 42)).toBe(42);
      expect(parsePositiveInt('   ', 42)).toBe(42);
      expect(parsePositiveInt('0', 42)).toBe(42);
      expect(parsePositiveInt('-5', 42)).toBe(42);
      expect(parsePositiveInt('1.5', 42)).toBe(42);
      expect(parsePositiveInt('abc', 42)).toBe(42);
    });
  });

  describe('buildThrottlerModuleOptions', () => {
    it('applique les valeurs par défaut et un message 429 en français', () => {
      const opts = buildThrottlerModuleOptions({}) as ThrottlerObjectOptions;
      expect(opts.throttlers).toEqual([
        {
          name: 'default',
          ttl: DEFAULT_THROTTLE_TTL_MS,
          limit: DEFAULT_THROTTLE_LIMIT,
        },
      ]);
      expect(opts.errorMessage).toBe(THROTTLE_ERROR_MESSAGE);
      expect(opts.errorMessage).toMatch(/[éèê]/i);
    });

    it('respecte THROTTLE_TTL_MS et THROTTLE_LIMIT valides', () => {
      const opts = buildThrottlerModuleOptions({
        THROTTLE_TTL_MS: '30000',
        THROTTLE_LIMIT: '50',
      }) as ThrottlerObjectOptions;
      expect(opts.throttlers).toEqual([
        { name: 'default', ttl: 30000, limit: 50 },
      ]);
    });

    it('skipIf ignore les contextes non HTTP (WebSocket, RPC) et conserve HTTP', () => {
      const opts = buildThrottlerModuleOptions({}) as ThrottlerObjectOptions;
      const skipIf = opts.skipIf as (ctx: ExecutionContext) => boolean;
      const wsCtx = { getType: () => 'ws' } as unknown as ExecutionContext;
      const rpcCtx = { getType: () => 'rpc' } as unknown as ExecutionContext;
      const httpCtx = { getType: () => 'http' } as unknown as ExecutionContext;

      expect(skipIf(wsCtx)).toBe(true);
      expect(skipIf(rpcCtx)).toBe(true);
      expect(skipIf(httpCtx)).toBe(false);
    });
  });

  describe('buildAuthThrottleOptions', () => {
    it('utilise des limites renforcées par défaut sur la clé du throttler default', () => {
      expect(buildAuthThrottleOptions({})).toEqual({
        default: {
          ttl: DEFAULT_AUTH_THROTTLE_TTL_MS,
          limit: DEFAULT_AUTH_THROTTLE_LIMIT,
        },
      });
    });

    it('accepte la personnalisation par environnement', () => {
      expect(
        buildAuthThrottleOptions({
          AUTH_THROTTLE_TTL_MS: '120000',
          AUTH_THROTTLE_LIMIT: '5',
        }),
      ).toEqual({ default: { ttl: 120000, limit: 5 } });
    });
  });

  describe('resolveTrustProxy', () => {
    it('active le premier proxy par défaut en production uniquement', () => {
      expect(resolveTrustProxy({ NODE_ENV: 'production' })).toBe(1);
      expect(resolveTrustProxy({ NODE_ENV: 'development' })).toBe(false);
      expect(resolveTrustProxy({})).toBe(false);
    });

    it('interprète booleans, nombres et listes CIDR', () => {
      expect(resolveTrustProxy({ TRUST_PROXY: 'true' })).toBe(1);
      expect(resolveTrustProxy({ TRUST_PROXY: 'FALSE' })).toBe(false);
      expect(resolveTrustProxy({ TRUST_PROXY: '2' })).toBe(2);
      expect(resolveTrustProxy({ TRUST_PROXY: '0' })).toBe(0);
      expect(resolveTrustProxy({ TRUST_PROXY: 'loopback, uniquelocal' })).toBe(
        'loopback, uniquelocal',
      );
    });
  });

  describe('configServiceToEnv et configureSecuriteHttp', () => {
    it('configServiceToEnv lit dynamiquement les valeurs de ConfigService', () => {
      const config = new ConfigService({
        CORS_ORIGIN: 'https://ecole.mg',
        NODE_ENV: 'production',
      });
      const env = configServiceToEnv(config);
      expect(env.CORS_ORIGIN).toBe('https://ecole.mg');
      expect(env.NODE_ENV).toBe('production');
      expect(env.VARIABLE_INEXISTANTE).toBeUndefined();
    });

    it('configureSecuriteHttp applique trust proxy, helmet et CORS depuis l’environnement fourni', () => {
      const useMock = jest.fn();
      const enableCorsMock = jest.fn();
      const setMock = jest.fn();
      const getMock = jest.fn();
      const app = {
        use: useMock,
        enableCors: enableCorsMock,
        get: getMock,
        getHttpAdapter: () => ({ getInstance: () => ({ set: setMock }) }),
      } as unknown as INestApplication;

      configureSecuriteHttp(app, {
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://ecole.mg',
        TRUST_PROXY: '2',
      });

      expect(setMock).toHaveBeenCalledWith('trust proxy', 2);
      expect(useMock).toHaveBeenCalledTimes(1);
      expect(typeof useMock.mock.calls[0][0]).toBe('function');
      expect(enableCorsMock).toHaveBeenCalledWith(
        expect.objectContaining({
          origin: ['https://ecole.mg'],
          credentials: true,
        }),
      );
      expect(getMock).not.toHaveBeenCalled();
    });

    it('configureSecuriteHttp lit ConfigService si aucun environnement n’est fourni', () => {
      const enableCorsMock = jest.fn();
      const setMock = jest.fn();
      const config = new ConfigService({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://config.mg',
      });
      const getMock = jest.fn().mockReturnValue(config);
      const app = {
        use: jest.fn(),
        enableCors: enableCorsMock,
        get: getMock,
        getHttpAdapter: () => ({ getInstance: () => ({ set: setMock }) }),
      } as unknown as INestApplication;

      configureSecuriteHttp(app);
      expect(getMock).toHaveBeenCalledWith(ConfigService);
      expect(enableCorsMock).toHaveBeenCalledWith(
        expect.objectContaining({ origin: ['https://config.mg'] }),
      );
      expect(setMock).toHaveBeenCalledWith('trust proxy', 1);
    });

    it('configureSecuriteHttp retombe sur process.env si ConfigService est indisponible ou sans méthode set', () => {
      const enableCorsMock = jest.fn();
      const app = {
        use: jest.fn(),
        enableCors: enableCorsMock,
        get: jest.fn(() => {
          throw new Error('ConfigService introuvable');
        }),
        getHttpAdapter: () => ({ getInstance: () => ({}) }),
      } as unknown as INestApplication;

      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        expect(() => configureSecuriteHttp(app)).not.toThrow();
      } finally {
        if (prevEnv === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = prevEnv;
        }
      }
      expect(enableCorsMock).toHaveBeenCalledTimes(1);
    });
  });
});
