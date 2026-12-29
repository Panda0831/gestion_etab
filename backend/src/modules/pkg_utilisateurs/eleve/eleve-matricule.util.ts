import { Prisma } from '@prisma/client';

/** Ancien matricule codé en dur dans le formulaire d'inscription à remplacer à la validation. */
export const ANCIEN_MATRICULE_FIGE = '3350';

/** Indique qu'un dossier élève doit recevoir un nouveau matricule automatique à la validation. */
export function estMatriculeAAttribuer(
  matricule: string | null | undefined,
): boolean {
  if (!matricule || matricule.trim().length === 0) return true;
  return matricule.trim() === ANCIEN_MATRICULE_FIGE;
}

/**
 * Alloue le matricule suivant `MAT-<année>-<séquence sur 5 chiffres>` pour un établissement.
 *
 * **Doit être appelé dans une transaction interactive Prisma (`$transaction`)** :
 * `pg_advisory_xact_lock` est conservé jusqu'à la fin de la transaction (commit ou rollback),
 * ce qui sérialise toutes les allocations d'un même couple (établissement, année) même sous
 * forte concurrence. Le verrou est consultatif et n'exige aucune migration de schéma.
 */
export async function allouerMatriculeDansTransaction(
  tx: Prisma.TransactionClient,
  etablissementId: string,
  annee: number = new Date().getFullYear(),
): Promise<string> {
  const prefixe = `MAT-${annee}-`;
  const cleVerrou = `eleve-matricule:${etablissementId}:${annee}`;

  // `pg_advisory_xact_lock` renvoie `void` : `$executeRaw` évite la désérialisation de colonne Prisma.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${cleVerrou}, 0))`;

  const existants = await tx.eleve.findMany({
    where: {
      matricule: { startsWith: prefixe },
      utilisateur: { etablissementId },
    },
    select: { matricule: true },
  });

  let maxSequence = 0;
  for (const eleve of existants) {
    const suffixe = eleve.matricule.slice(prefixe.length);
    if (!/^\d+$/.test(suffixe)) continue;
    const valeur = Number.parseInt(suffixe, 10);
    if (Number.isSafeInteger(valeur) && valeur > maxSequence) {
      maxSequence = valeur;
    }
  }

  return `${prefixe}${String(maxSequence + 1).padStart(5, '0')}`;
}
