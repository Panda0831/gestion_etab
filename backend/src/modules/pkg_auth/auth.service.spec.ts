import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

describe('AuthService', () => {
  let service: AuthService;

  const mockUser = {
    id: 'uuid-1',
    etablissementId: 'uuid-eb',
    email: 'jean@example.com',
    motDePasse: '$2a$10$hashedpassword',
    nom: 'Dupont',
    prenom: 'Jean',
    telephone: null,
    role: 'PROFESSEUR',
    actif: true,
    derniereConnexion: null,
    createdAt: new Date(),
  };

  const prisma = {
    utilisateur: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const jwtService = {
    signAsync: jest.fn().mockResolvedValue('jwt-token'),
    verifyAsync: jest
      .fn()
      .mockResolvedValue({ exp: Math.floor(Date.now() / 1000) + 3600 }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('register', () => {
    it("devrait refuser si l'email existe déjà dans l'établissement", async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(mockUser);
      const dto: RegisterDto = {
        etablissementId: 'uuid-eb',
        email: 'jean@example.com',
        motDePasse: 'secret123',
        nom: 'Dupont',
        prenom: 'Jean',
        role: 'PROFESSEUR',
      };
      await expect(service.register(dto)).rejects.toThrow(ConflictException);
    });

    it('devrait créer un utilisateur avec un mot de passe haché', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(null);
      let createdPassword = '';
      prisma.utilisateur.create.mockImplementation(
        ({ data }: { data: { motDePasse: string } }) => {
          createdPassword = data.motDePasse;
          return Promise.resolve({ ...mockUser, motDePasse: createdPassword });
        },
      );
      const dto: RegisterDto = {
        etablissementId: 'uuid-eb',
        email: 'jean@example.com',
        motDePasse: 'secret123',
        nom: 'Dupont',
        prenom: 'Jean',
        role: 'PROFESSEUR',
      };
      const result = await service.register(dto);
      expect(createdPassword).not.toBe('secret123');
      expect(createdPassword).toContain('$2');
      expect(result.accessToken).toBe('jwt-token');
      expect(result.utilisateur).not.toHaveProperty('motDePasse');
    });
  });

  describe('login', () => {
    it('devrait rejeter des identifiants invalides', async () => {
      prisma.utilisateur.findFirst.mockResolvedValue(null);
      const dto: LoginDto = { email: 'jean@example.com', motDePasse: 'wrong' };
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('devrait retourner un token si les identifiants sont valides', async () => {
      const hash = bcrypt.hashSync('secret123', 4);
      const validUser = { ...mockUser, motDePasse: hash };
      prisma.utilisateur.findFirst.mockResolvedValue(validUser);
      prisma.utilisateur.update.mockResolvedValue(validUser);

      const dto: LoginDto = {
        email: 'jean@example.com',
        motDePasse: 'secret123',
      };
      const result = await service.login(dto);
      expect(result.accessToken).toBe('jwt-token');
      expect(result.utilisateur).not.toHaveProperty('motDePasse');
      expect(prisma.utilisateur.update).toHaveBeenCalled();
    });

    it('devrait refuser un compte désactivé (401) sans mettre à jour derniereConnexion', async () => {
      const hash = bcrypt.hashSync('secret123', 4);
      const userInactif = { ...mockUser, motDePasse: hash, actif: false };
      prisma.utilisateur.findFirst.mockResolvedValue(userInactif);

      await expect(
        service.login({ email: 'jean@example.com', motDePasse: 'secret123' }),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        service.login({ email: 'jean@example.com', motDePasse: 'secret123' }),
      ).rejects.toThrow(/compte est désactivé/i);

      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('devrait chercher par couple (etablissementId, email) quand etablissementId est fourni', async () => {
      const hash = bcrypt.hashSync('secret123', 4);
      prisma.utilisateur.findUnique.mockResolvedValue({
        ...mockUser,
        motDePasse: hash,
      });
      prisma.utilisateur.update.mockResolvedValue(mockUser);

      await service.login({
        email: 'jean@example.com',
        motDePasse: 'secret123',
        etablissementId: 'uuid-eb',
      });
      expect(prisma.utilisateur.findUnique).toHaveBeenCalledWith({
        where: {
          etablissementId_email: {
            etablissementId: 'uuid-eb',
            email: 'jean@example.com',
          },
        },
      });
    });
  });

  describe('issueToken', () => {
    const dto: LoginDto = {
      email: 'jean@example.com',
      motDePasse: 'secret123',
    };

    it('retourne accessToken, tokenType Bearer et expiresIn pour un compte actif', async () => {
      const hash = bcrypt.hashSync('secret123', 4);
      prisma.utilisateur.findFirst.mockResolvedValue({
        ...mockUser,
        motDePasse: hash,
      });
      prisma.utilisateur.update.mockResolvedValue(mockUser);

      const result = await service.issueToken(dto);
      expect(result.accessToken).toBe('jwt-token');
      expect(result.tokenType).toBe('Bearer');
      expect(typeof result.expiresIn).toBe('number');
      expect(result.expiresIn!).toBeGreaterThan(0);
    });

    it('refuse un compte désactivé avec 401 et ne met pas à jour derniereConnexion', async () => {
      const hash = bcrypt.hashSync('secret123', 4);
      prisma.utilisateur.findFirst.mockResolvedValue({
        ...mockUser,
        motDePasse: hash,
        actif: false,
      });

      await expect(service.issueToken(dto)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(service.issueToken(dto)).rejects.toThrow(
        'Ce compte est désactivé. Veuillez contacter la direction de l’établissement.',
      );
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('rejette des identifiants invalides', async () => {
      prisma.utilisateur.findFirst.mockResolvedValue(null);
      await expect(service.issueToken(dto)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('profile', () => {
    it("devrait retourner l'utilisateur sans mot de passe", async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(mockUser);
      const result = await service.profile('uuid-1');
      expect(result).not.toHaveProperty('motDePasse');
      expect(result.id).toBe('uuid-1');
    });

    it("devrait lever une exception si l'utilisateur n'existe pas", async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(null);
      await expect(service.profile('uuid-inconnu')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('updateProfile', () => {
    it('met à jour uniquement nom, prenom et telephone (trim + telephone vide → null) sans jamais renvoyer motDePasse', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(mockUser);
      prisma.utilisateur.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockUser, ...data }),
      );

      const result = await service.updateProfile('uuid-1', {
        nom: '  Rakoto  ',
        prenom: '  Naina ',
        telephone: '   ',
      });

      const appel = prisma.utilisateur.update.mock.calls[0][0] as {
        where: { id: string };
        data: Record<string, unknown>;
      };
      expect(appel.where).toEqual({ id: 'uuid-1' });
      expect(appel.data).toEqual({
        nom: 'Rakoto',
        prenom: 'Naina',
        telephone: null,
      });
      expect(result).not.toHaveProperty('motDePasse');
      expect(result.nom).toBe('Rakoto');
      expect(result.telephone).toBeNull();
    });

    it('ne met à jour que les champs fournis et ignore role, email, etablissementId, actif et motDePasse même si présents', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(mockUser);
      prisma.utilisateur.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockUser, ...data }),
      );

      await service.updateProfile('uuid-1', {
        telephone: ' +261340000000 ',
        role: 'DIRECTEUR',
        email: 'pirate@example.com',
        etablissementId: 'autre-etab',
        actif: false,
        motDePasse: 'injecte',
      } as never);

      const appel = prisma.utilisateur.update.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data).toEqual({ telephone: '+261340000000' });
      expect(appel.data).not.toHaveProperty('role');
      expect(appel.data).not.toHaveProperty('email');
      expect(appel.data).not.toHaveProperty('etablissementId');
      expect(appel.data).not.toHaveProperty('actif');
      expect(appel.data).not.toHaveProperty('motDePasse');
    });

    it('rejette un nom ou prénom composé uniquement d’espaces (400) sans mise à jour', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(mockUser);
      await expect(
        service.updateProfile('uuid-1', { nom: '   ' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.updateProfile('uuid-1', { prenom: ' \t ' }),
      ).rejects.toThrow('Le prénom ne doit pas être vide');
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('lève UnauthorizedException si le compte est introuvable sans appeler update', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(null);
      await expect(
        service.updateProfile('uuid-inconnu', { nom: 'X' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    it('vérifie motDePasseActuel par bcrypt.compare, hache le nouveau et met à jour sans renvoyer de hash', async () => {
      const hashActuel = bcrypt.hashSync('AncienMdp123!', 10);
      prisma.utilisateur.findUnique.mockResolvedValue({
        ...mockUser,
        motDePasse: hashActuel,
      });
      prisma.utilisateur.update.mockResolvedValue(mockUser);

      const result = await service.changePassword('uuid-1', {
        motDePasseActuel: 'AncienMdp123!',
        nouveauMotDePasse: 'NouveauMdp456!',
      });

      expect(result).toEqual({
        message: 'Mot de passe modifié avec succès',
      });
      expect(result).not.toHaveProperty('motDePasse');
      expect(result).not.toHaveProperty('accessToken');

      const appel = prisma.utilisateur.update.mock.calls[0][0] as {
        where: { id: string };
        data: { motDePasse: string };
      };
      expect(appel.where).toEqual({ id: 'uuid-1' });
      expect(Object.keys(appel.data)).toEqual(['motDePasse']);
      expect(appel.data.motDePasse).not.toBe('NouveauMdp456!');
      expect(bcrypt.compareSync('NouveauMdp456!', appel.data.motDePasse)).toBe(
        true,
      );
    });

    it('rejette un motDePasseActuel incorrect avec BadRequestException (400, pas 401) sans toucher en base', async () => {
      const hashActuel = bcrypt.hashSync('AncienMdp123!', 10);
      prisma.utilisateur.findUnique.mockResolvedValue({
        ...mockUser,
        motDePasse: hashActuel,
      });

      await expect(
        service.changePassword('uuid-1', {
          motDePasseActuel: 'MauvaisMotDePasse',
          nouveauMotDePasse: 'NouveauMdp456!',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.changePassword('uuid-1', {
          motDePasseActuel: 'MauvaisMotDePasse',
          nouveauMotDePasse: 'NouveauMdp456!',
        }),
      ).rejects.toThrow('Le mot de passe actuel est incorrect');

      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('rejette un nouveau mot de passe identique à l’actuel (400)', async () => {
      const hashActuel = bcrypt.hashSync('AncienMdp123!', 10);
      prisma.utilisateur.findUnique.mockResolvedValue({
        ...mockUser,
        motDePasse: hashActuel,
      });

      await expect(
        service.changePassword('uuid-1', {
          motDePasseActuel: 'AncienMdp123!',
          nouveauMotDePasse: 'AncienMdp123!',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.changePassword('uuid-1', {
          motDePasseActuel: 'AncienMdp123!',
          nouveauMotDePasse: 'AncienMdp123!',
        }),
      ).rejects.toThrow(/différent du mot de passe actuel/);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('lève UnauthorizedException si le compte est introuvable', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(null);
      await expect(
        service.changePassword('uuid-inconnu', {
          motDePasseActuel: 'AncienMdp123!',
          nouveauMotDePasse: 'NouveauMdp456!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
