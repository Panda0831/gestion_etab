import { BadRequestException } from '@nestjs/common';
import { buildValidationPipe } from '../../../common/validation/validation-messages';
import { MotDePasseOublieDto } from './mot-de-passe-oublie.dto';
import { ReinitialiserMotDePasseDto } from './reinitialiser-mot-de-passe.dto';

describe('DTO Mot de passe oublié / réinitialisation', () => {
  const pipe = buildValidationPipe();

  const messagesDe = async (
    valeur: unknown,
    metatype: new (...args: never[]) => object,
  ): Promise<string[]> => {
    try {
      await pipe.transform(valeur, {
        type: 'body',
        metatype: metatype as never,
      });
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      const reponse = (err as BadRequestException).getResponse() as {
        message: string | string[];
      };
      return Array.isArray(reponse.message)
        ? reponse.message
        : [reponse.message];
    }
    throw new Error('La validation aurait dû échouer');
  };

  describe('MotDePasseOublieDto', () => {
    it('accepte un email seul ou avec etablissementId UUID, et retire les champs inconnus', async () => {
      const a = (await pipe.transform(
        { email: 'a@b.mg', role: 'DIRECTEUR' },
        { type: 'body', metatype: MotDePasseOublieDto },
      )) as Record<string, unknown>;
      expect(a).toEqual({ email: 'a@b.mg' });

      const b = (await pipe.transform(
        {
          email: 'a@b.mg',
          etablissementId: '11111111-1111-4111-8111-111111111111',
        },
        { type: 'body', metatype: MotDePasseOublieDto },
      )) as MotDePasseOublieDto;
      expect(b.etablissementId).toBe('11111111-1111-4111-8111-111111111111');
    });

    it('rejette un email invalide ou etablissementId non UUID avec messages français', async () => {
      const msgs = await messagesDe(
        { email: 'pas-un-email', etablissementId: 'abc' },
        MotDePasseOublieDto,
      );
      expect(msgs.some((m) => m.includes('email'))).toBe(true);
      expect(msgs.some((m) => m.includes('UUID'))).toBe(true);

      const vide = await messagesDe({}, MotDePasseOublieDto);
      expect(vide).toContain('L’adresse email ne doit pas être vide');
    });
  });

  describe('ReinitialiserMotDePasseDto', () => {
    it('exige token non vide et nouveauMotDePasse >= 6 caractères avec libellés français', async () => {
      const msgs = await messagesDe(
        { nouveauMotDePasse: 'abc' },
        ReinitialiserMotDePasseDto,
      );
      expect(msgs).toContain(
        'Le jeton de réinitialisation ne doit pas être vide',
      );
      expect(msgs).toContain(
        'Le nouveau mot de passe doit contenir au moins 6 caractères',
      );

      await expect(
        messagesDe(
          { token: '', nouveauMotDePasse: '123456' },
          ReinitialiserMotDePasseDto,
        ),
      ).resolves.toContain(
        'Le jeton de réinitialisation ne doit pas être vide',
      );
    });

    it('accepte une charge valide et ignore role/actif/email injectés', async () => {
      const out = (await pipe.transform(
        {
          token: 'header.payload.sig',
          nouveauMotDePasse: 'Valide123!',
          role: 'DIRECTEUR',
          email: 'pirate@x.mg',
        },
        { type: 'body', metatype: ReinitialiserMotDePasseDto },
      )) as Record<string, unknown>;

      expect(out).toEqual({
        token: 'header.payload.sig',
        nouveauMotDePasse: 'Valide123!',
      });
    });
  });
});
