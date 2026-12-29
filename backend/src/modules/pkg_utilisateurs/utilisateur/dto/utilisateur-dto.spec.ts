import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { buildValidationPipe } from '../../../../common/validation/validation-messages';
import { CreateUtilisateurDto } from './create-utilisateur.dto';
import { StatutUtilisateurDto } from './statut-utilisateur.dto';
import { UpdateUtilisateurDto } from './update-utilisateur.dto';

describe('DTO Utilisateur — validation et whitelist', () => {
  const pipe = buildValidationPipe();

  describe('UpdateUtilisateurDto', () => {
    it('accepte les champs profil autorisés', async () => {
      const dto = plainToInstance(UpdateUtilisateurDto, {
        nom: 'Rakoto',
        prenom: 'Naina',
        telephone: '+261341234567',
        email: 'naina@ecole.mg',
        motDePasse: 'secret123',
      });
      expect(await validate(dto)).toHaveLength(0);
    });

    it('rejette un mot de passe trop court ou un email invalide', async () => {
      const court = plainToInstance(UpdateUtilisateurDto, {
        motDePasse: '123',
      });
      expect((await validate(court)).length).toBeGreaterThan(0);

      const mauvaisEmail = plainToInstance(UpdateUtilisateurDto, {
        email: 'pas-un-email',
      });
      expect((await validate(mauvaisEmail)).length).toBeGreaterThan(0);
    });

    it('le pipe global whitelist supprime role, etablissementId et actif du corps reçu', async () => {
      const transforme = (await pipe.transform(
        {
          nom: 'Autorisé',
          role: 'DIRECTEUR',
          etablissementId: '11111111-1111-4111-8111-111111111111',
          actif: false,
        },
        { type: 'body', metatype: UpdateUtilisateurDto },
      )) as Record<string, unknown>;

      expect(transforme).toEqual({ nom: 'Autorisé' });
      expect(transforme).not.toHaveProperty('role');
      expect(transforme).not.toHaveProperty('etablissementId');
      expect(transforme).not.toHaveProperty('actif');
    });
  });

  describe('CreateUtilisateurDto', () => {
    it('exige un mot de passe d’au moins 6 caractères', async () => {
      const dto = plainToInstance(CreateUtilisateurDto, {
        etablissementId: '11111111-1111-4111-8111-111111111111',
        email: 'a@ecole.mg',
        motDePasse: '12345',
        nom: 'A',
        prenom: 'B',
        role: 'PROFESSEUR',
      });
      const erreurs = await validate(dto);
      expect(erreurs.some((e) => e.property === 'motDePasse')).toBe(true);
    });
  });

  describe('StatutUtilisateurDto', () => {
    it('exige un booléen actif', async () => {
      await expect(
        pipe.transform(
          { actif: 'oui' },
          { type: 'body', metatype: StatutUtilisateurDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform({}, { type: 'body', metatype: StatutUtilisateurDto }),
      ).rejects.toThrow(BadRequestException);

      const ok = (await pipe.transform(
        { actif: false },
        { type: 'body', metatype: StatutUtilisateurDto },
      )) as StatutUtilisateurDto;
      expect(ok.actif).toBe(false);
    });
  });
});
