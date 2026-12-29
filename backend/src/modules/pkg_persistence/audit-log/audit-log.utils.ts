import { Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';

export const VALEUR_MASQUEE_AUDIT = '[REDACTED]';
export const LONGUEUR_MAX_CHAINE_AUDIT = 500;
export const NB_MAX_CLES_OBJET_AUDIT = 50;
export const NB_MAX_ELEMENTS_TABLEAU_AUDIT = 50;
export const PROFONDEUR_MAX_AUDIT = 5;
export const TAILLE_MAX_JSON_AUDIT = 16_000;

const CLES_SENSIBLES_NORMALISEES = new Set([
  'motdepasse',
  'motdepasseactuel',
  'nouveaumotdepasse',
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'jwtsecret',
  'authorization',
  'cookie',
  'apikey',
]);

/** Normalise une clé (`access_token`, `Access-Token`, `motDePasse`…) pour repérer les secrets. */
export function normaliserCleAudit(cle: string): string {
  return cle.replace(/[\s_.-]/g, '').toLowerCase();
}

export function estCleSensibleAudit(cle: string): boolean {
  return CLES_SENSIBLES_NORMALISEES.has(normaliserCleAudit(cle));
}

export function estUuidValide(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && isUUID(valeur);
}

export function estObjetNonTableau(
  valeur: unknown,
): valeur is Record<string, unknown> {
  return (
    typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)
  );
}

function tronquerChaine(texte: string): string {
  return texte.length > LONGUEUR_MAX_CHAINE_AUDIT
    ? `${texte.slice(0, LONGUEUR_MAX_CHAINE_AUDIT)}…`
    : texte;
}

/**
 * Produit une copie JSON-compatible d'une valeur destinée à l'audit :
 * - masque tous les champs sensibles (même imbriqués ou avec variantes de nommage) ;
 * - borne la profondeur, la taille des chaînes, des tableaux et le nombre de clés ;
 * - gère les cycles de références, `Date`, `bigint`, `Buffer`, `NaN`/`Infinity` sans lever d'erreur.
 */
export function sanitiserPourAudit(
  valeur: unknown,
  profondeur = 0,
  ancetres = new Set<object>(),
): unknown {
  if (valeur === null || valeur === undefined) {
    return valeur ?? null;
  }
  if (typeof valeur === 'string') {
    return tronquerChaine(valeur);
  }
  if (typeof valeur === 'number') {
    return Number.isFinite(valeur) ? valeur : String(valeur);
  }
  if (typeof valeur === 'boolean') {
    return valeur;
  }
  if (typeof valeur === 'bigint') {
    return valeur.toString();
  }
  if (typeof valeur === 'function' || typeof valeur === 'symbol') {
    return '[NON_SÉRIALISABLE]';
  }

  if (typeof valeur !== 'object') {
    return null;
  }
  if (Buffer.isBuffer(valeur)) {
    return '[BINAIRE]';
  }
  if (valeur instanceof Date) {
    return valeur.toISOString();
  }
  if (ancetres.has(valeur)) {
    return '[CIRCULAIRE]';
  }
  if (profondeur >= PROFONDEUR_MAX_AUDIT) {
    return '[PROFONDEUR_MAX]';
  }

  ancetres.add(valeur);
  try {
    if (Array.isArray(valeur)) {
      return valeur
        .slice(0, NB_MAX_ELEMENTS_TABLEAU_AUDIT)
        .map((element) =>
          sanitiserPourAudit(element, profondeur + 1, ancetres),
        );
    }

    const sortie: Record<string, unknown> = {};
    const entrees = Object.entries(valeur).slice(0, NB_MAX_CLES_OBJET_AUDIT);
    for (const [cle, sousValeur] of entrees) {
      if (estCleSensibleAudit(cle)) {
        sortie[cle] = VALEUR_MASQUEE_AUDIT;
      } else {
        sortie[cle] = sanitiserPourAudit(sousValeur, profondeur + 1, ancetres);
      }
    }
    return sortie;
  } finally {
    ancetres.delete(valeur);
  }
}

/** Garantit que la valeur sanitisée reste sous `tailleMax` octets/caractères une fois sérialisée en JSON. */
export function bornerTailleJsonAudit(
  valeurSanitisee: unknown,
  tailleMax = TAILLE_MAX_JSON_AUDIT,
): Prisma.InputJsonValue | undefined {
  if (valeurSanitisee === undefined) {
    return undefined;
  }
  let brut: string | undefined;
  try {
    brut = JSON.stringify(valeurSanitisee);
  } catch {
    return { tronque: true, apercu: 'Sérialisation JSON impossible' };
  }
  if (!brut) {
    return undefined;
  }
  if (brut.length <= tailleMax) {
    return valeurSanitisee as Prisma.InputJsonValue;
  }
  if (tailleMax < 64) {
    return { tronque: true };
  }
  return {
    tronque: true,
    apercu: brut.slice(0, tailleMax - 64),
  };
}

/**
 * Construit le contenu de `AuditLog.nouvelleValeur` à partir de la requête HTTP :
 * le corps JSON sanitisé s'il est non vide, sinon les paramètres de route et de requête utiles.
 */
export function construireNouvelleValeurAudit(entree: {
  method: string;
  body?: unknown;
  query?: unknown;
  params?: unknown;
}): Prisma.InputJsonValue | undefined {
  let base: unknown;
  if (estObjetNonTableau(entree.body) && Object.keys(entree.body).length > 0) {
    base = entree.body;
  } else {
    base = {
      methode: entree.method.toUpperCase(),
      ...(estObjetNonTableau(entree.query) &&
      Object.keys(entree.query).length > 0
        ? { query: entree.query }
        : {}),
      ...(estObjetNonTableau(entree.params) &&
      Object.keys(entree.params).length > 0
        ? { params: entree.params }
        : {}),
    };
  }
  return bornerTailleJsonAudit(sanitiserPourAudit(base));
}

/** `action` est une colonne VARCHAR(100). */
export function construireActionAudit(
  methode: string,
  cheminRoute: string,
): string {
  return `${methode.toUpperCase()} ${cheminRoute || '/'}`.slice(0, 100);
}

/** `entite` est une colonne VARCHAR(50) : déduite du contrôleur (`EleveController` → `Eleve`), sinon de l'URL. */
export function resoudreEntiteAudit(
  nomControleur: string | undefined,
  cheminUrl: string,
): string {
  const suffixe = 'Controller';
  if (
    nomControleur &&
    nomControleur.endsWith(suffixe) &&
    nomControleur.length > suffixe.length
  ) {
    return nomControleur.slice(0, -suffixe.length).slice(0, 50);
  }
  if (
    nomControleur &&
    !nomControleur.endsWith(suffixe) &&
    nomControleur.trim()
  ) {
    return nomControleur.trim().slice(0, 50);
  }
  const segment = cheminUrl.split('/').filter(Boolean)[0] ?? 'inconnu';
  return segment.slice(0, 50);
}
