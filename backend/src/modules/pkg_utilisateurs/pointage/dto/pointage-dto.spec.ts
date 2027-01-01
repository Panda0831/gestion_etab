import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { StatutPointage } from '@prisma/client';
import { OPTIONS_PIPE_VALIDATION } from '../../../../common/validation/validation-messages';
import {
  convertirHeureEnDateUtc,
  determinerStatutPointage,
  estHeureHHmm,
  extraireHeureHHmm,
  heureDepuisInstant,
  jourCourantUtc,
  lireHeureLimiteArrivee,
  transformerEntreeHeure,
} from '../pointage-heure.util';
import { CreatePointageDto } from './create-pointage.dto';
import { LIMITE_POINTAGE_DEFAUT, QueryPointageDto } from './query-pointage.dto';
import { UpdatePointageDto } from './update-pointage.dto';

const PROF_UUID = 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d';

const pipe = new ValidationPipe(OPTIONS_PIPE_VALIDATION);

async function validerBody<T extends object>(
  metatype: new () => T,
  corps: Record<string, unknown>,
): Promise<T> {
  return pipe.transform(corps, { type: 'body', metatype }) as Promise<T>;
}

function extraireMessagesHttp(erreur: unknown): string[] {
  const ex = erreur as BadRequestException;
  const reponse = ex.getResponse() as { message?: string[] | string };
  if (Array.isArray(reponse.message)) return reponse.message;
  return [String(reponse.message ?? ex.message)];
}

describe('DTOs et utilitaires du pointage', () => {
  describe('CreatePointageDto', () => {
    it('accepte une création minimale sans heure ni statut', async () => {
      const dto = await validerBody(CreatePointageDto, {
        professeurId: PROF_UUID,
        datePointage: '2027-01-04',
      });
      expect(dto.professeurId).toBe(PROF_UUID);
      expect(dto.datePointage).toBe('2027-01-04');
      expect(dto.heureArrivee).toBeUndefined();
      expect(dto.heureDepart).toBeUndefined();
      expect(dto.statut).toBeUndefined();
    });

    it('transforme heureArrivee et heureDepart HH:mm en Date ISO sur 1970-01-01 UTC', async () => {
      const dto = await validerBody(CreatePointageDto, {
        professeurId: PROF_UUID,
        datePointage: '2027-01-04',
        heureArrivee: '07:25',
        heureDepart: '16:45',
      });
      expect(dto.heureArrivee).toBe('1970-01-01T07:25:00.000Z');
      expect(dto.heureDepart).toBe('1970-01-01T16:45:00.000Z');
    });

    it('accepte le format HH:mm:ss et normalise un datetime ISO avec fuseau en heure UTC', async () => {
      const dto = await validerBody(CreatePointageDto, {
        professeurId: PROF_UUID,
        datePointage: '2027-01-04T00:00:00.000Z',
        heureArrivee: '07:30:45',
        heureDepart: '2027-01-04T13:15:20+01:00',
      });
      expect(dto.heureArrivee).toBe('1970-01-01T07:30:45.000Z');
      expect(dto.heureDepart).toBe('1970-01-01T12:15:20.000Z');
    });

    it.each(['25:00', '07:60', '7h30', 'pas-une-heure', '2027-01-04'])(
      'rejette heureArrivee invalide « %s » avec un message français unique',
      async (heureArrivee) => {
        expect.hasAssertions();
        try {
          await validerBody(CreatePointageDto, {
            professeurId: PROF_UUID,
            datePointage: '2027-01-04',
            heureArrivee,
          });
        } catch (erreur) {
          expect(erreur).toBeInstanceOf(BadRequestException);
          const ex = erreur as BadRequestException;
          expect(extraireMessagesHttp(ex)).toEqual([
            'L’heure d’arrivée doit être une heure valide (HH:mm)',
          ]);
          const reponse = ex.getResponse() as Record<string, unknown>;
          expect(reponse.statusCode).toBe(400);
          expect(reponse.error).toBe('Bad Request');
        }
      },
    );

    it('valide réellement heureDepart (IsOptional présent : une valeur non vide invalide est rejetée)', async () => {
      expect.hasAssertions();
      try {
        await validerBody(CreatePointageDto, {
          professeurId: PROF_UUID,
          datePointage: '2027-01-04',
          heureDepart: '99:99',
        });
      } catch (erreur) {
        expect(extraireMessagesHttp(erreur)).toEqual([
          'L’heure de départ doit être une heure valide (HH:mm)',
        ]);
      }
    });

    it('rejette un professeurId non UUID, une date invalide ou un statut inconnu', async () => {
      await expect(
        validerBody(CreatePointageDto, {
          professeurId: 'pas-uuid',
          datePointage: 'hier',
          statut: 'EN_RETARD',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepte chaque valeur de StatutPointage', async () => {
      for (const statut of Object.values(StatutPointage)) {
        const dto = await validerBody(CreatePointageDto, {
          professeurId: PROF_UUID,
          datePointage: '2027-01-04',
          statut,
        });
        expect(dto.statut).toBe(statut);
      }
    });
  });

  describe('UpdatePointageDto', () => {
    it('accepte un corps vide ou partiel avec transformation des heures', async () => {
      const vide = await validerBody(UpdatePointageDto, {});
      expect(vide).toBeInstanceOf(UpdatePointageDto);

      const partiel = await validerBody(UpdatePointageDto, {
        heureDepart: '17:05',
        statut: StatutPointage.RETARD,
      });
      expect(partiel.heureDepart).toBe('1970-01-01T17:05:00.000Z');
      expect(partiel.statut).toBe(StatutPointage.RETARD);
    });

    it('écarte professeurId via whitelist (impossible de réaffecter le pointage à un autre enseignant)', async () => {
      const partiel = await validerBody(UpdatePointageDto, {
        professeurId: PROF_UUID,
        statut: StatutPointage.ABSENT,
      });
      expect(partiel).not.toHaveProperty('professeurId');
      expect(partiel.statut).toBe(StatutPointage.ABSENT);
    });
  });

  describe('QueryPointageDto', () => {
    it('convertit page et limit depuis des chaînes de query string', async () => {
      const query = (await pipe.transform(
        { page: '3', limit: '50', statut: 'PRESENT', date: '2027-01-04' },
        { type: 'query', metatype: QueryPointageDto },
      )) as QueryPointageDto;
      expect(query.page).toBe(3);
      expect(query.limit).toBe(50);
      expect(query.statut).toBe('PRESENT');
      expect(query.date).toBe('2027-01-04');
    });

    it('laisse page et limit indéfinis quand absents (défauts appliqués au service)', async () => {
      const query = (await pipe.transform(
        {},
        { type: 'query', metatype: QueryPointageDto },
      )) as QueryPointageDto;
      expect(query.page).toBeUndefined();
      expect(query.limit).toBeUndefined();
      expect(LIMITE_POINTAGE_DEFAUT).toBe(20);
    });

    it.each([
      { page: '0' },
      { page: '-2' },
      { page: 'abc' },
      { limit: '0' },
      { limit: '101' },
      { statut: 'INCONNU' },
      { professeurId: '123' },
      { date: 'pas-une-date' },
      { dateDebut: 'invalide' },
      { dateFin: '2027-99-99' },
    ])('rejette les paramètres invalides %p avec 400', async (params) => {
      await expect(
        pipe.transform(params, { type: 'query', metatype: QueryPointageDto }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('pointage-heure.util', () => {
    it('estHeureHHmm reconnaît uniquement les horaires valides', () => {
      expect(estHeureHHmm('00:00')).toBe(true);
      expect(estHeureHHmm('23:59:59')).toBe(true);
      expect(estHeureHHmm('24:00')).toBe(false);
      expect(estHeureHHmm('7:30')).toBe(false);
    });

    it('transformerEntreeHeure laisse les non-chaînes et entrées invalides inchangés', () => {
      expect(transformerEntreeHeure(undefined)).toBeUndefined();
      expect(transformerEntreeHeure(null)).toBeNull();
      expect(transformerEntreeHeure(730)).toBe(730);
      expect(transformerEntreeHeure('n importe quoi')).toBe('n importe quoi');
      expect(transformerEntreeHeure('2027-01-04T99:00:00Z')).toBe(
        '2027-01-04T99:00:00Z',
      );
    });

    it('convertirHeureEnDateUtc accepte une Date ou une chaîne HH:mm', () => {
      expect(convertirHeureEnDateUtc('08:05').toISOString()).toBe(
        '1970-01-01T08:05:00.000Z',
      );
      expect(
        convertirHeureEnDateUtc(
          new Date('2027-05-06T18:45:30.000Z'),
        ).toISOString(),
      ).toBe('1970-01-01T18:45:30.000Z');
    });

    it('heureDepuisInstant et jourCourantUtc raisonnent en UTC', () => {
      const instant = new Date('2027-01-04T06:15:42.000Z');
      expect(heureDepuisInstant(instant).toISOString()).toBe(
        '1970-01-01T06:15:42.000Z',
      );
      expect(jourCourantUtc(instant).toISOString()).toBe(
        '2027-01-04T00:00:00.000Z',
      );
    });

    it('heureDepuisInstant et jourCourantUtc utilisent l’instant courant par défaut', () => {
      jest.useFakeTimers();
      try {
        jest.setSystemTime(new Date('2027-01-04T18:45:30.000Z'));
        expect(heureDepuisInstant().toISOString()).toBe(
          '1970-01-01T18:45:30.000Z',
        );
        expect(jourCourantUtc().toISOString()).toBe('2027-01-04T00:00:00.000Z');
      } finally {
        jest.useRealTimers();
      }
    });

    it('extraireHeureHHmm gère Date, ISO, HH:mm et valeurs nulles/invalides', () => {
      expect(extraireHeureHHmm(new Date('1970-01-01T07:05:00.000Z'))).toBe(
        '07:05',
      );
      expect(extraireHeureHHmm('1970-01-01T16:40:12.000Z')).toBe('16:40');
      expect(extraireHeureHHmm('08:00')).toBe('08:00');
      expect(extraireHeureHHmm(null)).toBeNull();
      expect(extraireHeureHHmm(undefined)).toBeNull();
      expect(extraireHeureHHmm('')).toBeNull();
      expect(extraireHeureHHmm(new Date('invalide'))).toBeNull();
    });

    it('lireHeureLimiteArrivee lit POINTAGE_HEURE_LIMITE_ARRIVEE avec repli sur 07:30', () => {
      const ancienne = process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
      try {
        delete process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
        expect(lireHeureLimiteArrivee().toISOString()).toBe(
          '1970-01-01T07:30:00.000Z',
        );

        process.env.POINTAGE_HEURE_LIMITE_ARRIVEE = '08:15';
        expect(lireHeureLimiteArrivee().toISOString()).toBe(
          '1970-01-01T08:15:00.000Z',
        );

        process.env.POINTAGE_HEURE_LIMITE_ARRIVEE = 'invalide';
        expect(lireHeureLimiteArrivee().toISOString()).toBe(
          '1970-01-01T07:30:00.000Z',
        );

        process.env.POINTAGE_HEURE_LIMITE_ARRIVEE = '   ';
        expect(lireHeureLimiteArrivee().toISOString()).toBe(
          '1970-01-01T07:30:00.000Z',
        );
      } finally {
        if (ancienne === undefined) {
          delete process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
        } else {
          process.env.POINTAGE_HEURE_LIMITE_ARRIVEE = ancienne;
        }
      }
    });

    it('determinerStatutPointage applique la priorité ABSENT > RETARD > statut fourni > PRESENT', () => {
      const limite = new Date('1970-01-01T07:30:00.000Z');
      const tot = new Date('1970-01-01T07:10:00.000Z');
      const tard = new Date('1970-01-01T08:10:00.000Z');

      expect(
        determinerStatutPointage({
          statut: StatutPointage.ABSENT,
          heureArrivee: tard,
          heureLimite: limite,
        }),
      ).toBe(StatutPointage.ABSENT);

      expect(
        determinerStatutPointage({ heureArrivee: tard, heureLimite: limite }),
      ).toBe(StatutPointage.RETARD);

      expect(
        determinerStatutPointage({
          statut: StatutPointage.PRESENT,
          heureArrivee: tard,
          heureLimite: limite,
        }),
      ).toBe(StatutPointage.RETARD);

      expect(
        determinerStatutPointage({
          statut: StatutPointage.RETARD,
          heureArrivee: tot,
          heureLimite: limite,
        }),
      ).toBe(StatutPointage.RETARD);

      expect(
        determinerStatutPointage({ heureArrivee: tot, heureLimite: limite }),
      ).toBe(StatutPointage.PRESENT);

      expect(determinerStatutPointage({ heureLimite: limite })).toBe(
        StatutPointage.PRESENT,
      );

      expect(
        determinerStatutPointage({
          statut: StatutPointage.RETARD,
          heureLimite: limite,
        }),
      ).toBe(StatutPointage.RETARD);
    });
  });
});
