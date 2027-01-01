import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { RoleUtilisateur } from '@prisma/client';
import {
  OPTIONS_PIPE_VALIDATION,
  buildValidationPipe,
} from '../../../../common/validation/validation-messages';
import { QueryUtilisateurDto } from './query-utilisateur.dto';

const pipe = new ValidationPipe(OPTIONS_PIPE_VALIDATION);

function transformerQuery(valeur: Record<string, unknown>) {
  return pipe.transform(valeur, {
    type: 'query',
    metatype: QueryUtilisateurDto,
  }) as Promise<QueryUtilisateurDto>;
}

describe('QueryUtilisateurDto', () => {
  it('accepte une query vide (aucun filtre)', async () => {
    const dto = await transformerQuery({});
    expect(dto.search).toBeUndefined();
    expect(dto.role).toBeUndefined();
    expect(dto.roles).toBeUndefined();
    expect(dto.actif).toBeUndefined();
  });

  it('nettoie les espaces autour de search et conserve les valeurs valides', async () => {
    const dto = await transformerQuery({
      search: '  Rakoto  ',
      role: 'PROFESSEUR',
      actif: 'true',
    });
    expect(dto.search).toBe('Rakoto');
    expect(dto.role).toBe(RoleUtilisateur.PROFESSEUR);
    expect(dto.actif).toBe(true);
  });

  it('transforme actif="false" en booléen false (pas truthy)', async () => {
    const dto = await transformerQuery({ actif: 'false' });
    expect(dto.actif).toBe(false);
  });

  it('transforme roles CSV en tableau de rôles valides, ignore les segments vides', async () => {
    const dto = await transformerQuery({
      roles: ' PROFESSEUR , SECRETAIRE , ,COMPTABLE',
    });
    expect(dto.roles).toEqual([
      RoleUtilisateur.PROFESSEUR,
      RoleUtilisateur.SECRETAIRE,
      RoleUtilisateur.COMPTABLE,
    ]);
  });

  it('renvoie roles undefined pour une liste vide de virgules', async () => {
    const dto = await transformerQuery({ roles: ' , , ' });
    expect(dto.roles).toBeUndefined();
  });

  it('gère roles sous forme de tableau (query répétée) avec segments CSV et espaces', async () => {
    const dto = await transformerQuery({
      roles: [' PROFESSEUR , SECRETAIRE ', 'COMPTABLE', ''],
    });
    expect(dto.roles).toEqual([
      RoleUtilisateur.PROFESSEUR,
      RoleUtilisateur.SECRETAIRE,
      RoleUtilisateur.COMPTABLE,
    ]);
  });

  it('renvoie roles undefined pour un tableau de segments vides', async () => {
    const dto = await transformerQuery({ roles: ['', ' , '] });
    expect(dto.roles).toBeUndefined();
  });

  it('conserve les valeurs booléennes actif déjà typées et laisse passer search non chaîne au validateur', async () => {
    const dtoTrue = await transformerQuery({ actif: true });
    const dtoFalse = await transformerQuery({ actif: false });
    expect(dtoTrue.actif).toBe(true);
    expect(dtoFalse.actif).toBe(false);

    await expect(transformerQuery({ search: 123 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(transformerQuery({ roles: 123 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      transformerQuery({ roles: ['PROFESSEUR', 42] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('écarte les champs inconnus (etablissementId, motDePasse) via whitelist', async () => {
    const dto = await transformerQuery({
      search: 'a',
      etablissementId: '11111111-1111-4111-8111-111111111111',
      motDePasse: 'tentative',
    });
    expect(dto).not.toHaveProperty('etablissementId');
    expect(dto).not.toHaveProperty('motDePasse');
    expect(dto.search).toBe('a');
  });

  it.each([
    { search: 'x'.repeat(101) },
    { search: 12345 },
    { role: 'SUPER_ADMIN' },
    { roles: 'PROFESSEUR,INCONNU' },
    { roles: 'SUPER_ADMIN' },
    { actif: 'oui' },
    { actif: '1' },
  ])(
    'rejette les paramètres invalides %p en 400 avec message français',
    async (params) => {
      expect.hasAssertions();
      try {
        await transformerQuery(params);
      } catch (erreur) {
        expect(erreur).toBeInstanceOf(BadRequestException);
        const reponse = (erreur as BadRequestException).getResponse() as {
          message: string[];
        };
        expect(Array.isArray(reponse.message)).toBe(true);
        for (const msg of reponse.message) {
          expect(msg).not.toMatch(/should be|must be/i);
        }
      }
    },
  );

  it('utilise buildValidationPipe() (pipe global de l’application) sans erreur sur cas valide', async () => {
    const globalPipe = buildValidationPipe();
    const dto = (await globalPipe.transform(
      { roles: 'PROFESSEUR,ELEVE', actif: 'false', search: 'jean' },
      { type: 'query', metatype: QueryUtilisateurDto },
    )) as QueryUtilisateurDto;
    expect(dto.roles).toEqual([
      RoleUtilisateur.PROFESSEUR,
      RoleUtilisateur.ELEVE,
    ]);
    expect(dto.actif).toBe(false);
  });
});
