import { ForbiddenException } from '@nestjs/common';
import { RoleUtilisateur } from '@prisma/client';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../../pkg_auth/auth.constants';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateUtilisateurDto } from './dto/create-utilisateur.dto';
import { StatutUtilisateurDto } from './dto/statut-utilisateur.dto';
import { UpdateUtilisateurDto } from './dto/update-utilisateur.dto';
import { UtilisateurController } from './utilisateur.controller';
import { UtilisateurService } from './utilisateur.service';

const ETAB_A = '11111111-1111-4111-8111-111111111111';
const ETAB_B = '22222222-2222-4222-8222-222222222222';
const DIR_ID = '33333333-3333-4333-8333-333333333333';
const CIBLE_ID = '44444444-4444-4444-8444-444444444444';

function fabriquerUser(
  role: RoleUtilisateur,
  sub = DIR_ID,
  etablissementId = ETAB_A,
): JwtPayload {
  return {
    sub,
    email: `${role.toLowerCase()}@ecole.mg`,
    role,
    etablissementId,
  };
}

describe('UtilisateurController', () => {
  let controller: UtilisateurController;
  let service: {
    create: jest.Mock;
    findAll: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    updateStatut: jest.Mock;
  };

  beforeEach(() => {
    service = {
      create: jest.fn().mockResolvedValue({ id: CIBLE_ID }),
      findAll: jest.fn().mockResolvedValue([{ id: CIBLE_ID }]),
      findOne: jest.fn().mockResolvedValue({ id: CIBLE_ID }),
      update: jest.fn().mockResolvedValue({ id: CIBLE_ID }),
      remove: jest.fn().mockResolvedValue({ id: CIBLE_ID }),
      updateStatut: jest.fn().mockResolvedValue({ id: CIBLE_ID, actif: false }),
    };
    controller = new UtilisateurController(
      service as unknown as UtilisateurService,
    );
  });

  describe('métadonnées de sécurité (gardes globales)', () => {
    it('n’expose aucune route publique sur UtilisateurController', () => {
      const prototype = UtilisateurController.prototype as unknown as Record<
        string,
        object
      >;
      for (const methode of [
        'create',
        'findAll',
        'findOne',
        'updateStatut',
        'update',
        'remove',
      ]) {
        expect(
          Reflect.getMetadata(IS_PUBLIC_KEY, prototype[methode]),
        ).toBeFalsy();
        expect(
          Reflect.getMetadata(IS_PUBLIC_KEY, UtilisateurController),
        ).toBeFalsy();
      }
    });

    it('applique les bonnes restrictions @Roles sur chaque route sensible', () => {
      const prototype = UtilisateurController.prototype as unknown as Record<
        string,
        object
      >;
      const rolesDe = (nom: string) =>
        Reflect.getMetadata(ROLES_KEY, prototype[nom]) as
          RoleUtilisateur[] | undefined;

      expect(rolesDe('create')).toEqual([RoleUtilisateur.DIRECTEUR]);
      expect(rolesDe('updateStatut')).toEqual([RoleUtilisateur.DIRECTEUR]);
      expect(rolesDe('update')).toEqual([RoleUtilisateur.DIRECTEUR]);
      expect(rolesDe('remove')).toEqual([RoleUtilisateur.DIRECTEUR]);
      expect(rolesDe('findAll')).toEqual([
        RoleUtilisateur.DIRECTEUR,
        RoleUtilisateur.SECRETAIRE,
        RoleUtilisateur.COMPTABLE,
      ]);
    });
  });

  describe('délégation et scoping via le JWT', () => {
    it('create force l’etablissementId du JWT même si le DTO contient un autre établissement', async () => {
      const dto: CreateUtilisateurDto = {
        etablissementId: ETAB_B,
        email: 'a@ecole.mg',
        motDePasse: 'secret123',
        nom: 'A',
        prenom: 'B',
        role: RoleUtilisateur.SECRETAIRE,
      };
      await controller.create(dto, fabriquerUser(RoleUtilisateur.DIRECTEUR));
      expect(service.create).toHaveBeenCalledWith(dto, ETAB_A);
    });

    it('findAll scope sur l’etablissementId du JWT et applique des filtres vides par défaut', async () => {
      await controller.findAll(fabriquerUser(RoleUtilisateur.SECRETAIRE));
      expect(service.findAll).toHaveBeenCalledWith(ETAB_A, {});

      await controller.findAll(
        fabriquerUser(RoleUtilisateur.DIRECTEUR, DIR_ID, ETAB_B),
        undefined as unknown as Record<string, never>,
      );
      expect(service.findAll).toHaveBeenLastCalledWith(ETAB_B, {});
    });

    it('findAll transmet les filtres de query validés en gardant l’etablissementId du JWT (jamais celui de la query)', async () => {
      const query = {
        search: 'rakoto',
        role: RoleUtilisateur.PROFESSEUR,
        roles: [RoleUtilisateur.PROFESSEUR, RoleUtilisateur.SECRETAIRE],
        actif: true,
      };
      await controller.findAll(fabriquerUser(RoleUtilisateur.COMPTABLE), query);
      expect(service.findAll).toHaveBeenCalledWith(ETAB_A, query);
      expect(service.findAll.mock.calls[0][0]).toBe(ETAB_A);
    });

    it('updateStatut transmet l’id, l’état actif et le JWT du directeur connecté', async () => {
      const user = fabriquerUser(RoleUtilisateur.DIRECTEUR);
      const dto: StatutUtilisateurDto = { actif: false };
      await controller.updateStatut(CIBLE_ID, dto, user);
      expect(service.updateStatut).toHaveBeenCalledWith(CIBLE_ID, false, user);
    });

    it('update transmet l’etablissementId du JWT', async () => {
      const user = fabriquerUser(RoleUtilisateur.DIRECTEUR);
      const dto: UpdateUtilisateurDto = { nom: 'Nouveau' };
      await controller.update(CIBLE_ID, dto, user);
      expect(service.update).toHaveBeenCalledWith(CIBLE_ID, dto, ETAB_A);
    });

    it('remove transmet l’id et l’intégralité du JWT (pour l’anti-auto-suppression)', async () => {
      const user = fabriquerUser(RoleUtilisateur.DIRECTEUR);
      await controller.remove(CIBLE_ID, user);
      expect(service.remove).toHaveBeenCalledWith(CIBLE_ID, user);
    });
  });

  describe('contrôle d’accès de findOne', () => {
    it('autorise un membre de l’administration (directeur, secrétaire, comptable) à lire un autre compte du même établissement', async () => {
      for (const role of [
        RoleUtilisateur.DIRECTEUR,
        RoleUtilisateur.SECRETAIRE,
        RoleUtilisateur.COMPTABLE,
      ]) {
        await controller.findOne(CIBLE_ID, fabriquerUser(role));
      }
      expect(service.findOne).toHaveBeenCalledTimes(3);
      expect(service.findOne).toHaveBeenLastCalledWith(CIBLE_ID, ETAB_A);
    });

    it('autorise un utilisateur non admin (ELEVE, PROFESSEUR, PARENT) à consulter son propre compte', async () => {
      for (const role of [
        RoleUtilisateur.ELEVE,
        RoleUtilisateur.PROFESSEUR,
        RoleUtilisateur.PARENT,
      ]) {
        const user = fabriquerUser(role, CIBLE_ID);
        await controller.findOne(CIBLE_ID, user);
      }
      expect(service.findOne).toHaveBeenCalledTimes(3);
    });

    it('refuse (403) un utilisateur non admin qui tente de lire le compte d’un tiers', () => {
      const prof = fabriquerUser(RoleUtilisateur.PROFESSEUR, CIBLE_ID);
      expect(() => controller.findOne(DIR_ID, prof)).toThrow(
        ForbiddenException,
      );
      expect(service.findOne).not.toHaveBeenCalled();
    });
  });
});
