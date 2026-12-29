import { BadRequestException } from '@nestjs/common';
import { buildValidationPipe } from '../../../common/validation/validation-messages';
import { ChangePasswordDto } from './change-password.dto';
import { UpdateProfilDto } from './update-profil.dto';

describe('DTO Profil et mot de passe — whitelist et validation française', () => {
  const pipe = buildValidationPipe();

  describe('UpdateProfilDto', () => {
    it('conserve uniquement nom, prenom et telephone (supprime role, email, etablissementId, motDePasse, actif)', async () => {
      const transforme = (await pipe.transform(
        {
          nom: 'Rakoto',
          prenom: 'Jean',
          telephone: '+261341122233',
          role: 'DIRECTEUR',
          email: 'pirate@ecole.mg',
          etablissementId: '11111111-1111-4111-8111-111111111111',
          motDePasse: 'hacke',
          actif: false,
        },
        { type: 'body', metatype: UpdateProfilDto },
      )) as Record<string, unknown>;

      expect(transforme).toEqual({
        nom: 'Rakoto',
        prenom: 'Jean',
        telephone: '+261341122233',
      });
      for (const interdit of [
        'role',
        'email',
        'etablissementId',
        'motDePasse',
        'actif',
      ]) {
        expect(transforme).not.toHaveProperty(interdit);
      }
    });

    it('accepte un corps vide (aucune modification) et telephone chaîne vide', async () => {
      const vide = (await pipe.transform(
        {},
        { type: 'body', metatype: UpdateProfilDto },
      )) as UpdateProfilDto;
      expect(vide).toEqual({});

      const tel = (await pipe.transform(
        { telephone: '' },
        { type: 'body', metatype: UpdateProfilDto },
      )) as UpdateProfilDto;
      expect(tel.telephone).toBe('');
    });

    it('rejette nom ou prenom vide, non chaîne ou trop long avec messages français', async () => {
      await expect(
        pipe.transform(
          { nom: '' },
          { type: 'body', metatype: UpdateProfilDto },
        ),
      ).rejects.toThrow(BadRequestException);

      try {
        await pipe.transform(
          { prenom: '', nom: 42 },
          { type: 'body', metatype: UpdateProfilDto },
        );
        throw new Error('aurait dû échouer');
      } catch (erreur) {
        expect(erreur).toBeInstanceOf(BadRequestException);
        const reponse = (erreur as BadRequestException).getResponse() as {
          message: string | string[];
        };
        const messages = Array.isArray(reponse.message)
          ? reponse.message
          : [reponse.message];
        expect(messages.some((m) => m.includes('Le prénom'))).toBe(true);
        expect(messages.some((m) => m.includes('Le nom'))).toBe(true);
      }

      await expect(
        pipe.transform(
          { nom: 'a'.repeat(101) },
          { type: 'body', metatype: UpdateProfilDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('ChangePasswordDto', () => {
    it('exige motDePasseActuel et nouveauMotDePasse d’au moins 6 caractères avec libellés français', async () => {
      try {
        await pipe.transform(
          { nouveauMotDePasse: '123' },
          { type: 'body', metatype: ChangePasswordDto },
        );
        throw new Error('aurait dû échouer');
      } catch (erreur) {
        expect(erreur).toBeInstanceOf(BadRequestException);
        const reponse = (erreur as BadRequestException).getResponse() as {
          message: string | string[];
        };
        const messages = Array.isArray(reponse.message)
          ? reponse.message
          : [reponse.message];
        expect(messages).toContain(
          'Le mot de passe actuel ne doit pas être vide',
        );
        expect(messages).toContain(
          'Le nouveau mot de passe doit contenir au moins 6 caractères',
        );
      }
    });

    it('accepte un changement valide et retire les champs non déclarés', async () => {
      const transforme = (await pipe.transform(
        {
          motDePasseActuel: 'Ancien123!',
          nouveauMotDePasse: 'Nouveau456!',
          role: 'DIRECTEUR',
          actif: false,
        },
        { type: 'body', metatype: ChangePasswordDto },
      )) as Record<string, unknown>;

      expect(transforme).toEqual({
        motDePasseActuel: 'Ancien123!',
        nouveauMotDePasse: 'Nouveau456!',
      });
    });
  });
});
