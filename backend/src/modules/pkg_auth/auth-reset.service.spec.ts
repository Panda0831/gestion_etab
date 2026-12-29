import { BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AuthService,
  MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE,
  MESSAGE_LIEN_RESET_INVALIDE,
  MESSAGE_LIEN_RESET_UTILISE,
  MESSAGE_RESET_REUSSI,
} from './auth.service';
import {
  PURPOSE_RESET_PASSWORD,
  RESET_PASSWORD_EXPIRES_IN,
} from './auth.constants';

const mockSendMail = jest.fn().mockResolvedValue({ accepted: [] });
jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({
    sendMail: (...args: unknown[]) => mockSendMail(...args),
  })),
}));

describe('AuthService — mot de passe oublié / réinitialisation', () => {
  const SECRET = 'secret-unite-reset';
  const APP_URL_ORIGINALE = process.env.APP_URL;
  const NODE_ENV_ORIGINAL = process.env.NODE_ENV;

  let currentHash = '';
  const mockUser = {
    id: '11111111-1111-4111-8111-111111111111',
    etablissementId: '22222222-2222-4222-8222-222222222222',
    email: 'jean@example.com',
    motDePasse: '',
    nom: 'Dupont',
    prenom: 'Jean',
    telephone: null,
    role: 'PROFESSEUR',
    actif: true,
    derniereConnexion: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const prisma = {
    utilisateur: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };

  let jwtService: JwtService;
  let service: AuthService;

  const extraireTokenDuLien = (lien: string): string => {
    const url = new URL(lien);
    expect(url.pathname).toBe('/reinitialisation-mot-de-passe');
    const token = url.searchParams.get('token');
    expect(token).toBeTruthy();
    return token as string;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    process.env.APP_URL = 'http://localhost:5173/';
    process.env.NODE_ENV = 'test';

    currentHash = bcrypt.hashSync('AncienMotDePasse123!', 10);
    prisma.utilisateur.findUnique.mockImplementation(() =>
      Promise.resolve({ ...mockUser, motDePasse: currentHash }),
    );
    prisma.utilisateur.findFirst.mockImplementation(() =>
      Promise.resolve({ ...mockUser, motDePasse: currentHash }),
    );
    prisma.utilisateur.update.mockImplementation(
      ({ data }: { data: { motDePasse: string } }) => {
        currentHash = data.motDePasse;
        return Promise.resolve({ ...mockUser, motDePasse: currentHash });
      },
    );

    jwtService = new JwtService({
      secret: SECRET,
      signOptions: { expiresIn: '7d' },
    });
    service = new AuthService(prisma as unknown as PrismaService, jwtService);
  });

  afterAll(() => {
    if (APP_URL_ORIGINALE === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = APP_URL_ORIGINALE;
    if (NODE_ENV_ORIGINAL === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = NODE_ENV_ORIGINAL;
  });

  describe('demanderReinitialisationMotDePasse', () => {
    it('renvoie le message générique sans lien ni email quand le compte est inconnu', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(null);

      const res = await service.demanderReinitialisationMotDePasse({
        email: 'inconnu@example.com',
      });

      expect(res).toEqual({ message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE });
      expect(res).not.toHaveProperty('lienReinitialisation');
      expect(nodemailer.createTransport).not.toHaveBeenCalled();
      expect(mockSendMail).not.toHaveBeenCalled();
    });

    it('renvoie exactement le même message générique pour un compte désactivé (sans lien)', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({
        ...mockUser,
        actif: false,
      });

      const res = await service.demanderReinitialisationMotDePasse({
        email: mockUser.email,
      });

      expect(res).toEqual({ message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE });
      expect(res).not.toHaveProperty('lienReinitialisation');
      expect(mockSendMail).not.toHaveBeenCalled();
    });

    it('sans SMTP hors production : renvoie le lien avec un JWT de 30 min (purpose reset-password + empreinte)', async () => {
      const res = await service.demanderReinitialisationMotDePasse({
        email: mockUser.email,
      });

      expect(res.message).toBe(MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE);
      expect(res.lienReinitialisation).toBeDefined();
      expect(res.lienReinitialisation).toMatch(
        /^http:\/\/localhost:5173\/reinitialisation-mot-de-passe\?token=/,
      );
      const token = extraireTokenDuLien(res.lienReinitialisation as string);
      const payload = await jwtService.verifyAsync<{
        sub: string;
        purpose: string;
        fp: string;
        iat: number;
        exp: number;
      }>(token, { secret: SECRET });

      expect(payload.sub).toBe(mockUser.id);
      expect(payload.purpose).toBe(PURPOSE_RESET_PASSWORD);
      expect(payload.fp).toMatch(/^[0-9a-f]{32}$/);
      expect(payload.exp - payload.iat).toBe(30 * 60);
      expect(RESET_PASSWORD_EXPIRES_IN).toBe('30m');
      // Le payload ne contient ni email, ni rôle, ni mot de passe
      expect(Object.keys(payload).sort()).toEqual(
        ['exp', 'fp', 'iat', 'jti', 'purpose', 'sub'].sort(),
      );
      expect(mockSendMail).not.toHaveBeenCalled();
    });

    it('en production sans SMTP : ne renvoie JAMAIS lienReinitialisation même pour un compte actif', async () => {
      process.env.NODE_ENV = 'production';

      const res = await service.demanderReinitialisationMotDePasse({
        email: mockUser.email,
      });

      expect(res).toEqual({ message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE });
      expect(Object.keys(res)).toEqual(['message']);
      expect(mockSendMail).not.toHaveBeenCalled();
    });

    it('avec SMTP configuré : envoie l’email au bon destinataire, sans lien dans la réponse, et réutilise le transporter', async () => {
      process.env.SMTP_HOST = 'smtp.ecole.mg';
      process.env.SMTP_FROM = 'EduGest <no-reply@ecole.mg>';
      process.env.SMTP_PORT = '587';
      process.env.SMTP_USER = 'smtp-user';
      process.env.SMTP_PASSWORD = 'smtp-pass';
      process.env.APP_URL = 'https://ecole.exemple.mg';

      const res1 = await service.demanderReinitialisationMotDePasse({
        email: mockUser.email,
      });
      const res2 = await service.demanderReinitialisationMotDePasse({
        email: mockUser.email,
        etablissementId: mockUser.etablissementId,
      });

      expect(res1).toEqual({ message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE });
      expect(res2).toEqual({ message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE });
      expect(nodemailer.createTransport).toHaveBeenCalledTimes(1);
      expect(nodemailer.createTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'smtp.ecole.mg',
          port: 587,
          secure: false,
          auth: { user: 'smtp-user', pass: 'smtp-pass' },
        }),
      );
      expect(mockSendMail).toHaveBeenCalledTimes(2);
      const mail = mockSendMail.mock.calls[0][0] as {
        from: string;
        to: string;
        subject: string;
        text: string;
      };
      expect(mail.from).toBe('EduGest <no-reply@ecole.mg>');
      expect(mail.to).toBe(mockUser.email);
      expect(mail.subject).toContain('Réinitialisation');
      expect(mail.text).toContain(
        'https://ecole.exemple.mg/reinitialisation-mot-de-passe?token=',
      );
      expect(mail.text).toContain('30 minutes');
      expect(mockSendMail.mock.calls[1][0]).toMatchObject({
        to: mockUser.email,
      });
      // La recherche avec etablissementId cible la clé composée
      expect(prisma.utilisateur.findUnique).toHaveBeenCalledWith({
        where: {
          etablissementId_email: {
            etablissementId: mockUser.etablissementId,
            email: mockUser.email,
          },
        },
      });
    });

    it('tolère une panne SMTP (warn + message générique identique, jamais d’exception)', async () => {
      process.env.SMTP_HOST = 'smtp.ecole.mg';
      process.env.SMTP_FROM = 'no-reply@ecole.mg';
      mockSendMail.mockRejectedValueOnce(new Error('SMTP down'));
      const warnSpy = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => undefined);

      const res = await service.demanderReinitialisationMotDePasse({
        email: mockUser.email,
      });

      expect(res).toEqual({ message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE });
      expect(res).not.toHaveProperty('lienReinitialisation');
      expect(warnSpy).toHaveBeenCalled();
      // L'URL contenant le jeton ne doit pas être journalisée dans le message d'erreur
      expect(String(warnSpy.mock.calls[0][0])).not.toContain('token=');
    });
  });

  describe('reinitialiserMotDePasse', () => {
    it('réinitialise le mot de passe avec un jeton valide, et rend le jeton inutilisable une 2e fois (usage unique)', async () => {
      const { lienReinitialisation } =
        await service.demanderReinitialisationMotDePasse({
          email: mockUser.email,
        });
      const token = extraireTokenDuLien(lienReinitialisation as string);

      const res1 = await service.reinitialiserMotDePasse({
        token,
        nouveauMotDePasse: 'NouveauMotDePasse456!',
      });

      expect(res1).toEqual({ message: MESSAGE_RESET_REUSSI });
      expect(res1).not.toHaveProperty('accessToken');
      expect(res1).not.toHaveProperty('motDePasse');
      expect(currentHash).not.toBe('NouveauMotDePasse456!');
      expect(bcrypt.compareSync('NouveauMotDePasse456!', currentHash)).toBe(
        true,
      );

      // 2e utilisation du MÊME jeton : refusé car le hash du mot de passe a changé
      await expect(
        service.reinitialiserMotDePasse({
          token,
          nouveauMotDePasse: 'AutreMotDePasse789!',
        }),
      ).rejects.toThrow(MESSAGE_LIEN_RESET_UTILISE);
      expect(prisma.utilisateur.update).toHaveBeenCalledTimes(1);
      expect(bcrypt.compareSync('NouveauMotDePasse456!', currentHash)).toBe(
        true,
      );
    });

    it('invalide tous les autres liens émis avant un changement de mot de passe (y compris via /auth/password)', async () => {
      const { lienReinitialisation } =
        await service.demanderReinitialisationMotDePasse({
          email: mockUser.email,
        });
      const tokenReset = extraireTokenDuLien(lienReinitialisation as string);

      // L'utilisateur change finalement son mot de passe depuis son profil
      await service.changePassword(mockUser.id, {
        motDePasseActuel: 'AncienMotDePasse123!',
        nouveauMotDePasse: 'ChangeDepuisProfil1!',
      });

      await expect(
        service.reinitialiserMotDePasse({
          token: tokenReset,
          nouveauMotDePasse: 'TentativeApresChangement1!',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(bcrypt.compareSync('ChangeDepuisProfil1!', currentHash)).toBe(
        true,
      );
    });

    it('refuse un jeton de session JWT classique (même signé avec le bon secret)', async () => {
      const jetonSession = await jwtService.signAsync(
        {
          sub: mockUser.id,
          email: mockUser.email,
          role: mockUser.role,
          etablissementId: mockUser.etablissementId,
        },
        { expiresIn: '7d' },
      );

      await expect(
        service.reinitialiserMotDePasse({
          token: jetonSession,
          nouveauMotDePasse: 'NouveauMotDePasse456!',
        }),
      ).rejects.toThrow(MESSAGE_LIEN_RESET_INVALIDE);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('refuse un jeton expiré (après 30 min)', async () => {
      const jetonExpire = await jwtService.signAsync(
        {
          sub: mockUser.id,
          purpose: PURPOSE_RESET_PASSWORD,
          fp: 'a'.repeat(32),
        },
        { expiresIn: -60 },
      );

      await expect(
        service.reinitialiserMotDePasse({
          token: jetonExpire,
          nouveauMotDePasse: 'NouveauMotDePasse456!',
        }),
      ).rejects.toThrow(MESSAGE_LIEN_RESET_INVALIDE);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('refuse un jeton falsifié ou une signature d’un autre secret', async () => {
      const autreService = new JwtService({
        secret: 'autre-secret',
        signOptions: { expiresIn: '30m' },
      });
      const fauxJeton = await autreService.signAsync({
        sub: mockUser.id,
        purpose: PURPOSE_RESET_PASSWORD,
        fp: 'a'.repeat(32),
      });

      for (const mauvais of [
        'pas-un-jwt',
        fauxJeton,
        'eyJhbGciOiJIUzI1NiJ9.x.y',
      ]) {
        await expect(
          service.reinitialiserMotDePasse({
            token: mauvais,
            nouveauMotDePasse: 'NouveauMotDePasse456!',
          }),
        ).rejects.toThrow(MESSAGE_LIEN_RESET_INVALIDE);
      }
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('refuse un jeton dont le compte a été désactivé ou supprimé entre-temps', async () => {
      const { lienReinitialisation } =
        await service.demanderReinitialisationMotDePasse({
          email: mockUser.email,
        });
      const token = extraireTokenDuLien(lienReinitialisation as string);

      prisma.utilisateur.findUnique.mockResolvedValueOnce({
        ...mockUser,
        motDePasse: currentHash,
        actif: false,
      });
      await expect(
        service.reinitialiserMotDePasse({
          token,
          nouveauMotDePasse: 'NouveauMotDePasse456!',
        }),
      ).rejects.toThrow(MESSAGE_LIEN_RESET_INVALIDE);

      prisma.utilisateur.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.reinitialiserMotDePasse({
          token,
          nouveauMotDePasse: 'NouveauMotDePasse456!',
        }),
      ).rejects.toThrow(MESSAGE_LIEN_RESET_INVALIDE);

      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });
  });
});
