import { StatutPointage } from '@prisma/client';

/**
 * Les colonnes PostgreSQL `TIME` sont lues par Prisma sous forme de `Date`
 * situées sur le 1970-01-01 (UTC). On normalise toutes les heures sur cette base
 * pour garantir des comparaisons et une sérialisation cohérentes en UTC.
 */
export const BASE_HEURE_ANNEE = 1970;
export const BASE_HEURE_MOIS_INDEX = 0;
export const BASE_HEURE_JOUR = 1;

export const HEURE_LIMITE_ARRIVEE_DEFAUT = '07:30';

const REGEX_HHMM = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

/** Indique si une chaîne est une heure valide au format HH:mm ou HH:mm:ss. */
export function estHeureHHmm(valeur: string): boolean {
  return REGEX_HHMM.test(valeur.trim());
}

/**
 * Transforme une entrée heure (`"07:30"`, `"07:30:15"` ou datetime ISO) en chaîne
 * ISO 8601 sur la date de base `1970-01-01` en UTC. Les entrées non reconnues sont
 * renvoyées telles quelles afin d'être rejetées par `@IsDateString()`.
 */
export function transformerEntreeHeure(valeur: unknown): unknown {
  if (typeof valeur !== 'string') return valeur;
  const brut = valeur.trim();

  const matchHoraire = REGEX_HHMM.exec(brut);
  if (matchHoraire) {
    const [, h, m, s = '00'] = matchHoraire;
    return new Date(
      Date.UTC(
        BASE_HEURE_ANNEE,
        BASE_HEURE_MOIS_INDEX,
        BASE_HEURE_JOUR,
        Number(h),
        Number(m),
        Number(s),
        0,
      ),
    ).toISOString();
  }

  if (brut.includes('T')) {
    const date = new Date(brut);
    if (!Number.isNaN(date.getTime())) {
      return new Date(
        Date.UTC(
          BASE_HEURE_ANNEE,
          BASE_HEURE_MOIS_INDEX,
          BASE_HEURE_JOUR,
          date.getUTCHours(),
          date.getUTCMinutes(),
          date.getUTCSeconds(),
          0,
        ),
      ).toISOString();
    }
  }

  return valeur;
}

/**
 * Convertit une valeur d'heure déjà validée en `Date` sur `1970-01-01` (UTC),
 * prête à être persistée dans une colonne `@db.Time`.
 */
export function convertirHeureEnDateUtc(valeur: string | Date): Date {
  const source =
    valeur instanceof Date
      ? valeur
      : new Date(transformerEntreeHeure(valeur) as string);
  return new Date(
    Date.UTC(
      BASE_HEURE_ANNEE,
      BASE_HEURE_MOIS_INDEX,
      BASE_HEURE_JOUR,
      source.getUTCHours(),
      source.getUTCMinutes(),
      source.getUTCSeconds(),
      0,
    ),
  );
}

/** Heure courante (UTC) exprimée sur la date de base `1970-01-01`. */
export function heureDepuisInstant(maintenant: Date = new Date()): Date {
  return new Date(
    Date.UTC(
      BASE_HEURE_ANNEE,
      BASE_HEURE_MOIS_INDEX,
      BASE_HEURE_JOUR,
      maintenant.getUTCHours(),
      maintenant.getUTCMinutes(),
      maintenant.getUTCSeconds(),
      0,
    ),
  );
}

/** Normalise une date de pointage (`@db.Date`) à minuit UTC (`YYYY-MM-DD`). */
export function debutJourUtc(valeur: string | Date): Date {
  const jour =
    valeur instanceof Date
      ? valeur.toISOString().slice(0, 10)
      : valeur.trim().slice(0, 10);
  return new Date(`${jour}T00:00:00.000Z`);
}

/** Date calendaire du jour courant à minuit UTC. */
export function jourCourantUtc(maintenant: Date = new Date()): Date {
  return debutJourUtc(maintenant);
}

/** Extrait l'heure au format `HH:mm` (UTC) d'une `Date` ou d'une chaîne ISO. */
export function extraireHeureHHmm(
  valeur: Date | string | null | undefined,
): string | null {
  if (valeur === null || valeur === undefined || valeur === '') return null;
  if (typeof valeur === 'string') {
    const indiceT = valeur.indexOf('T');
    return indiceT >= 0
      ? valeur.slice(indiceT + 1, indiceT + 6)
      : valeur.slice(0, 5);
  }
  if (Number.isNaN(valeur.getTime())) return null;
  const heures = String(valeur.getUTCHours()).padStart(2, '0');
  const minutes = String(valeur.getUTCMinutes()).padStart(2, '0');
  return `${heures}:${minutes}`;
}

/**
 * Lit l'heure limite d'arrivée configurée via `POINTAGE_HEURE_LIMITE_ARRIVEE`
 * (`HH:mm` ou `HH:mm:ss` UTC). Retombe sur `07:30` si absente ou invalide.
 */
export function lireHeureLimiteArrivee(): Date {
  const brute = (process.env.POINTAGE_HEURE_LIMITE_ARRIVEE ?? '').trim();
  const source = estHeureHHmm(brute) ? brute : HEURE_LIMITE_ARRIVEE_DEFAUT;
  const [heures, minutes] = source.split(':').map(Number);
  return new Date(
    Date.UTC(
      BASE_HEURE_ANNEE,
      BASE_HEURE_MOIS_INDEX,
      BASE_HEURE_JOUR,
      heures,
      minutes,
      0,
      0,
    ),
  );
}

/**
 * Règle de détermination du statut d'un pointage :
 * - `ABSENT` explicitement fourni est toujours respecté ;
 * - sinon une heure d'arrivée postérieure à l'heure limite entraîne `RETARD` ;
 * - sinon on conserve le statut fourni, ou `PRESENT` par défaut.
 */
export function determinerStatutPointage(params: {
  statut?: StatutPointage;
  heureArrivee?: Date | null;
  heureLimite: Date;
}): StatutPointage {
  const { statut, heureArrivee, heureLimite } = params;
  if (statut === StatutPointage.ABSENT) return StatutPointage.ABSENT;
  if (heureArrivee && heureArrivee.getTime() > heureLimite.getTime()) {
    return StatutPointage.RETARD;
  }
  return statut ?? StatutPointage.PRESENT;
}
