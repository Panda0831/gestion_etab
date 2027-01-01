import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../../prisma/prisma.service';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateUtilisateurDto } from './dto/create-utilisateur.dto';
import { UpdateUtilisateurDto } from './dto/update-utilisateur.dto';
import { UtilisateurService } from './utilisateur.service';

const ETAB_A = '11111111-1111-4111-8111-111111111111';
const ETAB_B = '22222222-2222-4222-8222-222222222222';
const USER_DIR = '33333333-3333-4333-8333-333333333333';
const USER_CIBLE = '44444444-4444-4444-8444-444444444444';
const USER_AUTRE = '55555555-5555-4555-8555-555555555555';

const userBase = {
  id: USER_CIBLE,
  etablissementId: ETAB_A,
  email: 'cible@ecole.mg',
  motDePasse: '$2a$10$hashinitial',
  nom: 'Rakoto',
  prenom: 'Jean',
  telephone: '+261340000000',
  role: RoleUtilisateur.PROFESSEUR,
  actif: true,
  derniereConnexion: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

const directorJwt: JwtPayload = {
  sub: USER_DIR,
  email: 'directeur@ecole.mg',
  role: RoleUtilisateur.DIRECTEUR,
  etablissementId: ETAB_A,
};

describe('UtilisateurService', () => {
  let service: UtilisateurService;
  let prisma: {
    utilisateur: {
      create: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      utilisateur: {
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...userBase,
            ...data,
            id: USER_CIBLE,
          }),
        ),
        findMany: jest
          .fn()
          .mockResolvedValue([
            userBase,
            { ...userBase, id: USER_AUTRE, motDePasse: '$2a$10$autrehash' },
          ]),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest
          .fn()
          .mockImplementation(({ where, data }) =>
            Promise.resolve({ ...userBase, id: where.id, ...data }),
          ),
        delete: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve({ ...userBase, id: where.id }),
          ),
      },
    };
    service = new UtilisateurService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    const dto: CreateUtilisateurDto = {
      etablissementId: ETAB_B, // doit être ignoré au profit du paramètre scopé ETAB_A
      email: 'prof@ecole.mg',
      motDePasse: 'MotDePasseClair123',
      nom: 'Rabe',
      prenom: 'Paul',
      telephone: '+261341112233',
      role: RoleUtilisateur.PROFESSEUR,
    };

    it('force l’établissement passé en paramètre, hache le mot de passe et ne renvoie jamais le hash', async () => {
      const result = await service.create(dto, ETAB_A);

      const appelCreate = prisma.utilisateur.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appelCreate.data.etablissementId).toBe(ETAB_A);
      expect(appelCreate.data.email).toBe('prof@ecole.mg');
      expect(appelCreate.data.motDePasse).not.toBe('MotDePasseClair123');
      expect(
        bcrypt.compareSync(
          'MotDePasseClair123',
          appelCreate.data.motDePasse as string,
        ),
      ).toBe(true);
      expect(result).not.toHaveProperty('motDePasse');
      expect(result.etablissementId).toBe(ETAB_A);
    });

    it('vérifie l’unicité de l’email dans l’établissement avant création et lève 409 sinon', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({ id: USER_AUTRE });

      await expect(service.create(dto, ETAB_A)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith({
        where: { etablissementId: ETAB_A, email: 'prof@ecole.mg' },
        select: { id: true },
      });
      expect(prisma.utilisateur.create).not.toHaveBeenCalled();
    });

    it('traduit une violation de contrainte unique Prisma P2002 en ConflictException (409)', async () => {
      prisma.utilisateur.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '5.22.0',
        }),
      );

      await expect(service.create(dto, ETAB_A)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage une erreur inattendue autre que P2002', async () => {
      prisma.utilisateur.create.mockRejectedValueOnce(
        new Error('panne inattendue'),
      );
      await expect(service.create(dto, ETAB_A)).rejects.toThrow(
        'panne inattendue',
      );
    });
  });

  describe('findAll', () => {
    it('filtre toujours par etablissementId et masque tous les mots de passe', async () => {
      const users = await service.findAll(ETAB_A);

      expect(prisma.utilisateur.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { etablissementId: ETAB_A },
          orderBy: { createdAt: 'desc' },
        }),
      );
      expect(users).toHaveLength(2);
      for (const u of users) {
        expect(u).not.toHaveProperty('motDePasse');
      }
    });

    it('construit un OR insensible à la casse sur nom, prenom, email et telephone pour search', async () => {
      await service.findAll(ETAB_A, { search: '  Rakoto  ' });

      const appel = prisma.utilisateur.findMany.mock.calls[0][0];
      expect(appel.where.etablissementId).toBe(ETAB_A);
      expect(appel.where.OR).toEqual([
        { nom: { contains: 'Rakoto', mode: 'insensitive' } },
        { prenom: { contains: 'Rakoto', mode: 'insensitive' } },
        { email: { contains: 'Rakoto', mode: 'insensitive' } },
        { telephone: { contains: 'Rakoto', mode: 'insensitive' } },
      ]);
    });

    it('ignore un search vide ou composé uniquement d’espaces', async () => {
      await service.findAll(ETAB_A, { search: '   ' });
      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        etablissementId: ETAB_A,
      });
    });

    it('filtre par rôle unique quand role est fourni (sans roles)', async () => {
      await service.findAll(ETAB_A, {
        role: RoleUtilisateur.PROFESSEUR,
      });
      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        etablissementId: ETAB_A,
        role: RoleUtilisateur.PROFESSEUR,
      });
    });

    it('filtre par liste de rôles (in) quand roles est fourni et priorise roles sur role', async () => {
      await service.findAll(ETAB_A, {
        role: RoleUtilisateur.ELEVE,
        roles: [RoleUtilisateur.PROFESSEUR, RoleUtilisateur.SECRETAIRE],
      });
      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        etablissementId: ETAB_A,
        role: { in: [RoleUtilisateur.PROFESSEUR, RoleUtilisateur.SECRETAIRE] },
      });
    });

    it('ignore un tableau roles vide et retombe sur role', async () => {
      await service.findAll(ETAB_A, {
        role: RoleUtilisateur.COMPTABLE,
        roles: [],
      });
      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        etablissementId: ETAB_A,
        role: RoleUtilisateur.COMPTABLE,
      });
    });

    it('filtre sur actif=false (strictement false, pas ignoré) et actif=true', async () => {
      await service.findAll(ETAB_A, { actif: false });
      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        etablissementId: ETAB_A,
        actif: false,
      });

      await service.findAll(ETAB_A, { actif: true });
      expect(prisma.utilisateur.findMany.mock.calls[1][0].where).toEqual({
        etablissementId: ETAB_A,
        actif: true,
      });
    });

    it('combine tous les filtres tout en gardant etablissementId racine obligatoire', async () => {
      await service.findAll(ETAB_A, {
        search: '034',
        roles: [RoleUtilisateur.PROFESSEUR],
        actif: true,
      });
      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        etablissementId: ETAB_A,
        role: { in: [RoleUtilisateur.PROFESSEUR] },
        actif: true,
        OR: [
          { nom: { contains: '034', mode: 'insensitive' } },
          { prenom: { contains: '034', mode: 'insensitive' } },
          { email: { contains: '034', mode: 'insensitive' } },
          { telephone: { contains: '034', mode: 'insensitive' } },
        ],
      });
    });
  });

  describe('findOne', () => {
    it('rejette un id non UUID avec BadRequestException sans appeler la base', async () => {
      await expect(service.findOne('pas-un-uuid', ETAB_A)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.utilisateur.findFirst).not.toHaveBeenCalled();
    });

    it('recherche avec la clause { id, etablissementId } et lève 404 si introuvable (cross-tenant)', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(null);
      await expect(service.findOne(USER_CIBLE, ETAB_B)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: USER_CIBLE, etablissementId: ETAB_B },
        }),
      );
    });

    it('retourne l’utilisateur sans motDePasse quand il appartient à l’établissement', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({
        ...userBase,
        etablissement: { id: ETAB_A, nom: 'École A', type: 'LYCEE' },
        eleve: null,
        parent: null,
      });
      const res = await service.findOne(USER_CIBLE, ETAB_A);
      expect(res.id).toBe(USER_CIBLE);
      expect(res).not.toHaveProperty('motDePasse');
    });
  });

  describe('update', () => {
    it('ne met à jour que les champs autorisés, hache le nouveau mot de passe et ignore role/etablissementId/actif', async () => {
      prisma.utilisateur.findFirst
        .mockResolvedValueOnce(userBase) // findOne (scoping)
        .mockResolvedValueOnce(null); // verifierEmailDisponible

      const dtoAvecChampsInterdits = {
        nom: 'RakotoModifie',
        email: 'nouveau@ecole.mg',
        motDePasse: 'NouveauMdp2026',
        role: RoleUtilisateur.DIRECTEUR,
        etablissementId: ETAB_B,
        actif: false,
      } as unknown as UpdateUtilisateurDto;

      const res = await service.update(
        USER_CIBLE,
        dtoAvecChampsInterdits,
        ETAB_A,
      );

      const appelUpdate = prisma.utilisateur.update.mock.calls[0][0] as {
        where: { id: string };
        data: Record<string, unknown>;
      };
      expect(appelUpdate.where).toEqual({ id: USER_CIBLE });
      expect(Object.keys(appelUpdate.data).sort()).toEqual([
        'email',
        'motDePasse',
        'nom',
      ]);
      expect(appelUpdate.data).not.toHaveProperty('role');
      expect(appelUpdate.data).not.toHaveProperty('etablissementId');
      expect(appelUpdate.data).not.toHaveProperty('actif');
      expect(appelUpdate.data.motDePasse).not.toBe('NouveauMdp2026');
      expect(res).not.toHaveProperty('motDePasse');
    });

    it('met à jour le téléphone lorsqu’il est explicitement fourni', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(userBase);
      const res = await service.update(
        USER_CIBLE,
        { telephone: '0341234567' },
        ETAB_A,
      );
      const data = (
        prisma.utilisateur.update.mock.calls[0][0] as {
          data: Record<string, unknown>;
        }
      ).data;
      expect(data).toEqual({ telephone: '0341234567' });
      expect(res.telephone).toBe('0341234567');
      expect(res).not.toHaveProperty('motDePasse');
    });

    it('ne hache pas le mot de passe si non fourni et ne touche pas email si absent', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(userBase);
      await service.update(USER_CIBLE, { prenom: 'Paul' }, ETAB_A);

      const data = (
        prisma.utilisateur.update.mock.calls[0][0] as {
          data: Record<string, unknown>;
        }
      ).data;
      expect(data).toEqual({ prenom: 'Paul' });
      expect(prisma.utilisateur.findFirst).toHaveBeenCalledTimes(1);
    });

    it('lève 409 si le nouvel email est déjà pris dans l’établissement', async () => {
      prisma.utilisateur.findFirst
        .mockResolvedValueOnce(userBase)
        .mockResolvedValueOnce({ id: USER_AUTRE });

      await expect(
        service.update(USER_CIBLE, { email: 'pris@ecole.mg' }, ETAB_A),
      ).rejects.toThrow(ConflictException);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('traduit P2002 sur update en ConflictException et propage les autres erreurs', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(userBase);
      prisma.utilisateur.update.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique', {
          code: 'P2002',
          clientVersion: '5.22.0',
        }),
      );
      await expect(
        service.update(USER_CIBLE, { email: 'x@ecole.mg' }, ETAB_A),
      ).rejects.toThrow(ConflictException);

      prisma.utilisateur.findFirst.mockResolvedValueOnce(userBase);
      prisma.utilisateur.update.mockRejectedValueOnce(
        new Error('erreur disque'),
      );
      await expect(
        service.update(USER_CIBLE, { nom: 'X' }, ETAB_A),
      ).rejects.toThrow('erreur disque');
    });

    it('lève 404 sans mise à jour si la cible appartient à un autre établissement', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.update(USER_CIBLE, { nom: 'X' }, ETAB_B),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('supprime une cible du même établissement et renvoie un objet SANS motDePasse', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(userBase);

      const res = await service.remove(USER_CIBLE, directorJwt);
      expect(prisma.utilisateur.delete).toHaveBeenCalledWith({
        where: { id: USER_CIBLE },
      });
      expect(res.id).toBe(USER_CIBLE);
      expect(res).not.toHaveProperty('motDePasse');
    });

    it('interdit à un directeur de supprimer son propre compte (400)', async () => {
      const selfUser = { ...userBase, id: USER_DIR };
      prisma.utilisateur.findFirst.mockResolvedValueOnce(selfUser);

      await expect(service.remove(USER_DIR, directorJwt)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.utilisateur.delete).not.toHaveBeenCalled();
    });

    it('renvoie 404 sans suppression pour une cible d’un autre établissement', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.remove(USER_CIBLE, {
          ...directorJwt,
          etablissementId: ETAB_B,
        }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.utilisateur.delete).not.toHaveBeenCalled();
    });
  });

  describe('updateStatut', () => {
    it('désactive un compte de l’établissement et renvoie l’utilisateur assaini', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(userBase);
      const res = await service.updateStatut(USER_CIBLE, false, directorJwt);

      expect(prisma.utilisateur.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: USER_CIBLE },
          data: { actif: false },
        }),
      );
      expect(res.actif).toBe(false);
      expect(res).not.toHaveProperty('motDePasse');
    });

    it('réactive un compte désactivé', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({
        ...userBase,
        actif: false,
      });
      const res = await service.updateStatut(USER_CIBLE, true, directorJwt);
      expect(res.actif).toBe(true);
    });

    it('interdit au directeur de désactiver son propre compte (400) sans toucher en base', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({
        ...userBase,
        id: USER_DIR,
      });
      await expect(
        service.updateStatut(USER_DIR, false, directorJwt),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('autorise un directeur à passer son propre statut à actif (idempotent)', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({
        ...userBase,
        id: USER_DIR,
      });
      const res = await service.updateStatut(USER_DIR, true, directorJwt);
      expect(res.actif).toBe(true);
    });

    it('renvoie 404 sans modification si la cible appartient à un autre établissement (cross-tenant)', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.updateStatut(USER_CIBLE, false, directorJwt),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });

    it('renvoie 400 pour un identifiant cible non UUID', async () => {
      await expect(
        service.updateStatut('invalide', false, directorJwt),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.utilisateur.update).not.toHaveBeenCalled();
    });
  });
});
