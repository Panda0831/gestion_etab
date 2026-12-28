import helmet from 'helmet';
import { buildHelmetOptions } from './helmet-options';

describe('Helmet options', () => {
  it('autorise les scripts et styles inline requis par Swagger UI', () => {
    const opts = buildHelmetOptions({ NODE_ENV: 'development' });
    const directives = (
      opts.contentSecurityPolicy as {
        directives: Record<string, string[] | null>;
      }
    ).directives;

    expect(directives.scriptSrc).toContain("'unsafe-inline'");
    expect(directives.styleSrc).toContain("'unsafe-inline'");
    expect(directives.imgSrc).toEqual(
      expect.arrayContaining(["'self'", 'data:', 'https:']),
    );
    expect(directives.upgradeInsecureRequests).toBeNull();
    expect(opts.crossOriginEmbedderPolicy).toBe(false);
    expect(opts.hsts).toBe(false);
  });

  it('active HSTS en production sans forcer upgrade-insecure-requests (compatible HTTP LAN)', () => {
    const opts = buildHelmetOptions({ NODE_ENV: 'production' });
    expect(opts.hsts).toEqual({
      maxAge: 15552000,
      includeSubDomains: true,
    });
    const directives = (
      opts.contentSecurityPolicy as {
        directives: Record<string, string[] | null>;
      }
    ).directives;
    expect(directives.upgradeInsecureRequests).toBeNull();
  });

  it('produit un middleware Express fonctionnel sans exception', () => {
    const middleware = helmet(buildHelmetOptions({ NODE_ENV: 'development' }));
    const setHeader = jest.fn();
    const req = { method: 'GET', headers: {} };
    const res = {
      getHeader: jest.fn(),
      setHeader,
      removeHeader: jest.fn(),
    };
    const next = jest.fn();
    expect(() =>
      middleware(req as never, res as never, next as (err?: unknown) => void),
    ).not.toThrow();
    expect(next).toHaveBeenCalled();
    const headerNames = setHeader.mock.calls.map((c) =>
      String(c[0]).toLowerCase(),
    );
    expect(headerNames).toContain('content-security-policy');
    expect(headerNames).toContain('x-content-type-options');
  });
});
