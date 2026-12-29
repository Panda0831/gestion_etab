import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PURPOSE_RESET_PASSWORD } from '../auth.constants';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const SECRET = 'secret-guard-test';
  let jwtService: JwtService;
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: JwtAuthGuard;

  const creerContexte = (authorization?: string): ExecutionContext =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          headers: authorization ? { authorization } : {},
        }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    jwtService = new JwtService({ secret: SECRET });
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    guard = new JwtAuthGuard(jwtService, reflector as unknown as Reflector);
  });

  it('laisse passer une route @Public() sans jeton', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    await expect(guard.canActivate(creerContexte())).resolves.toBe(true);
  });

  it('accepte un jeton de session valide et peuple request.user', async () => {
    const token = await jwtService.signAsync({
      sub: 'u1',
      email: 'a@b.mg',
      role: 'PROFESSEUR',
      etablissementId: 'e1',
    });
    const req = { headers: { authorization: `Bearer ${token}` } };
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect((req as { user?: { sub?: string } }).user?.sub).toBe('u1');
  });

  it('REJETTE un jeton de réinitialisation (purpose = reset-password) présenté en Bearer → 401', async () => {
    const jetonReset = await jwtService.signAsync({
      sub: '11111111-1111-4111-8111-111111111111',
      purpose: PURPOSE_RESET_PASSWORD,
      fp: 'a'.repeat(32),
    });
    const req = { headers: { authorization: `Bearer ${jetonReset}` } };
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    expect((req as { user?: unknown }).user).toBeUndefined();
  });

  it('rejette tout jeton portant un purpose spécial non prévu', async () => {
    const token = await jwtService.signAsync({
      sub: 'u1',
      purpose: 'invitation',
    });
    await expect(
      guard.canActivate(creerContexte(`Bearer ${token}`)),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejette un jeton absent ou invalide', async () => {
    await expect(guard.canActivate(creerContexte())).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(
      guard.canActivate(creerContexte('Bearer jeton.invalide')),
    ).rejects.toThrow(UnauthorizedException);
  });
});
