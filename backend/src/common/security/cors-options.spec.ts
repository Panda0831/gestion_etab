import {
  buildCorsOptions,
  buildCorsOrigins,
  DEV_CORS_ORIGINS,
  parseOrigins,
} from './cors-options';

describe('CORS par environnement', () => {
  describe('parseOrigins', () => {
    it('découpe par virgule, retire les espaces et le slash final', () => {
      expect(
        parseOrigins(' https://a.mg/ , http://b.mg:8080/ ,, https://c.mg '),
      ).toEqual(['https://a.mg', 'http://b.mg:8080', 'https://c.mg']);
    });

    it('renvoie un tableau vide si la valeur est absente ou blanche', () => {
      expect(parseOrigins(undefined)).toEqual([]);
      expect(parseOrigins(null)).toEqual([]);
      expect(parseOrigins(' , , ')).toEqual([]);
    });
  });

  describe('buildCorsOrigins', () => {
    it('donne la priorité à CORS_ORIGIN (liste explicite nettoyée)', () => {
      expect(
        buildCorsOrigins({
          NODE_ENV: 'production',
          CORS_ORIGIN: 'https://ecole.mg, https://portail.mg/',
          APP_URL: 'https://autre.mg',
        }),
      ).toEqual(['https://ecole.mg', 'https://portail.mg']);
    });

    it('gère CORS_ORIGIN=* sans activer credentials', () => {
      const origines = buildCorsOrigins({
        NODE_ENV: 'production',
        CORS_ORIGIN: '*',
      });
      expect(origines).toBe('*');
      const opts = buildCorsOptions({ CORS_ORIGIN: '*' });
      expect(opts.origin).toBe('*');
      expect(opts.credentials).toBe(false);
    });

    it('autorise les origines Vite locales et APP_URL en développement', () => {
      const origines = buildCorsOrigins({
        NODE_ENV: 'development',
        APP_URL: 'http://localhost:5173/',
      });
      for (const origin of DEV_CORS_ORIGINS) {
        expect(origines).toContain(origin);
      }
      expect(Array.isArray(origines) && origines).toHaveLength(
        DEV_CORS_ORIGINS.length,
      );
    });

    it('en production sans CORS_ORIGIN, se limite à APP_URL si définie', () => {
      expect(
        buildCorsOrigins({
          NODE_ENV: 'production',
          APP_URL: 'https://lycee-exemple.mg/',
        }),
      ).toEqual(['https://lycee-exemple.mg']);
    });

    it('en production sans CORS_ORIGIN ni APP_URL, renvoie [] (jamais false ni *)', () => {
      const origines = buildCorsOrigins({ NODE_ENV: 'production' });
      expect(origines).toEqual([]);
      expect(origines).not.toBe('*');
      const opts = buildCorsOptions({ NODE_ENV: 'production' });
      expect(opts.origin).toEqual([]);
      expect(opts.credentials).toBe(true);
    });
  });

  describe('buildCorsOptions', () => {
    it('expose les en-têtes utiles (Content-Disposition, X-RateLimit, Retry-After) et préflight en cache', () => {
      const opts = buildCorsOptions({ CORS_ORIGIN: 'https://ecole.mg' });
      expect(opts.methods).toContain('PATCH');
      expect(opts.allowedHeaders).toContain('Authorization');
      expect(opts.allowedHeaders).toContain('X-Request-Id');
      expect(opts.exposedHeaders).toEqual(
        expect.arrayContaining([
          'Content-Disposition',
          'Retry-After',
          'X-Request-Id',
        ]),
      );
      expect(opts.maxAge).toBe(600);
    });
  });
});
