import {
  BadRequestException,
  ValidationPipe,
  ValidationPipeOptions,
} from '@nestjs/common';
import { ValidationError } from 'class-validator';

/** Noms de champs traduits en libellés français naturels pour les messages. */
const LIBELLES_CHAMPS: Record<string, string> = {
  id: 'L’identifiant',
  code: 'Le code',
  jour: 'Le jour',
  email: 'L’adresse email',
  motDePasse: 'Le mot de passe',
  password: 'Le mot de passe',
  motDePasseActuel: 'Le mot de passe actuel',
  nouveauMotDePasse: 'Le nouveau mot de passe',
  token: 'Le jeton de réinitialisation',
  nom: 'Le nom',
  prenom: 'Le prénom',
  telephone: 'Le numéro de téléphone',
  role: 'Le rôle',
  actif: 'Le statut du compte',
  etablissementId: 'L’identifiant de l’établissement',
  classeId: 'L’identifiant de la classe',
  matiereId: 'L’identifiant de la matière',
  professeurId: 'L’identifiant de l’enseignant',
  utilisateurId: 'L’identifiant de l’utilisateur',
  eleveId: 'L’identifiant de l’élève',
  responsableId: 'L’identifiant du responsable',
  clubEvenementId: 'L’identifiant du club ou événement',
  coursId: 'L’identifiant du cours',
  evaluationId: 'L’identifiant de l’évaluation',
  bulletinId: 'L’identifiant du bulletin',
  noteId: 'L’identifiant de la note',
  niveauId: 'L’identifiant du niveau',
  montant: 'Le montant',
  quantite: 'La quantité',
  valeur: 'La note',
  moyenneMatiere: 'La moyenne de la matière',
  moyenneGenerale: 'La moyenne générale',
  coefficient: 'Le coefficient',
  seuilRattrapage: 'Le seuil de rattrapage',
  rang: 'Le rang',
  titre: 'Le titre',
  nomFichier: 'Le nom du fichier',
  type: 'Le type',
  statut: 'Le statut',
  statutInscription: 'Le statut d’inscription',
  motif: 'Le motif du refus',
  mention: 'La mention',
  dateNaissance: 'La date de naissance',
  dateEvaluation: 'La date de l’évaluation',
  dateActivite: 'La date de l’activité',
  dateDebut: 'La date de début',
  dateFin: 'La date de fin',
  anneeScolaire: 'L’année scolaire',
  anneeScolaireReinscription: 'L’année scolaire de réinscription',
  numeroPeriode: 'Le numéro de période',
  periode: 'La période',
  mode: 'Le mode de paiement',
  modeNotation: 'Le mode de notation',
  referenceTransaction: 'La référence de transaction',
  action: 'L’action',
  entite: 'L’entité',
  contenu: 'Le contenu',
  description: 'La description',
  url: 'L’URL',
  taille: 'La taille du fichier',
  budgetEstime: 'Le budget estimé',
  heureDebut: 'L’heure de début',
  heureFin: 'L’heure de fin',
  heureArrivee: 'L’heure d’arrivée',
  heureDepart: 'L’heure de départ',
  datePointage: 'La date de pointage',
  date: 'La date',
  page: 'Le numéro de page',
  limit: 'Le nombre d’éléments par page',
  search: 'Le terme de recherche',
  roles: 'Le filtre de rôles',
  notes: 'La liste des notes',
  membres: 'Les membres',
  organisateurs: 'Les organisateurs',
};

const escapeRegExp = (texte: string): string =>
  texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface ModeleContrainte {
  regex: string;
  traduire: (label: string, groupes: string[]) => string;
}

/**
 * Gabarits exacts des messages anglais générés par défaut par class-validator.
 * Un message personnalisé (ex. « Le montant doit être strictement positif ») ne
 * correspond pas à ces gabarits et est donc conservé tel quel.
 */
const MODELES: Record<string, ModeleContrainte> = {
  isNotEmpty: {
    regex: '^${p} should not be empty$',
    traduire: (label) => `${label} ne doit pas être vide`,
  },
  isDefined: {
    regex: '^${p} should not be null or undefined$',
    traduire: (label) => `${label} est obligatoire`,
  },
  isEmail: {
    regex: '^${p} must be an email$',
    traduire: (label) => `${label} doit être une adresse email valide`,
  },
  isUuid: {
    regex: '^${p} must be a UUID$',
    traduire: (label) => `${label} doit être un identifiant UUID valide`,
  },
  isUUID: {
    regex: '^${p} must be a UUID$',
    traduire: (label) => `${label} doit être un identifiant UUID valide`,
  },
  isString: {
    regex: '^${p} must be a string$',
    traduire: (label) => `${label} doit être une chaîne de caractères`,
  },
  isBoolean: {
    regex: '^${p} must be a boolean value$',
    traduire: (label) =>
      `${label} doit être une valeur booléenne (true ou false)`,
  },
  isArray: {
    regex: '^${p} must be an array$',
    traduire: (label) => `${label} doit être une liste`,
  },
  isObject: {
    regex: '^${p} must be an object$',
    traduire: (label) => `${label} doit être un objet JSON`,
  },
  isDate: {
    regex: '^${p} must be a Date instance$',
    traduire: (label) => `${label} doit être une date valide`,
  },
  isDateString: {
    regex: '^${p} must be a valid ISO 8601 date string$',
    traduire: (label) =>
      `${label} doit être une date au format ISO 8601 (ex. 2026-12-28)`,
  },
  isIso8601: {
    regex: '^${p} must be a valid ISO 8601 date string$',
    traduire: (label) =>
      `${label} doit être une date au format ISO 8601 (ex. 2026-12-28)`,
  },
  isInt: {
    regex: '^${p} must be an integer number$',
    traduire: (label) => `${label} doit être un nombre entier`,
  },
  isNumber: {
    regex: '^${p} must be a number conforming to the specified constraints$',
    traduire: (label) => `${label} doit être un nombre valide`,
  },
  min: {
    regex: '^${p} must not be less than ([^\\s]+)$',
    traduire: (label, [min]) => `${label} doit être supérieur ou égal à ${min}`,
  },
  max: {
    regex: '^${p} must not be greater than ([^\\s]+)$',
    traduire: (label, [max]) => `${label} doit être inférieur ou égal à ${max}`,
  },
  minLength: {
    regex: '^${p} must be longer than or equal to (\\d+) characters$',
    traduire: (label, [min]) =>
      `${label} doit contenir au moins ${min} caractères`,
  },
  maxLength: {
    regex: '^${p} must be shorter than or equal to (\\d+) characters$',
    traduire: (label, [max]) =>
      `${label} doit contenir au plus ${max} caractères`,
  },
  isEnum: {
    regex: '^${p} must be one of the following values: (.*)$',
    traduire: (label, [valeurs]) =>
      `${label} doit être l’une des valeurs suivantes : ${valeurs}`,
  },
  isIn: {
    regex: '^${p} must be one of the following values: (.*)$',
    traduire: (label, [valeurs]) =>
      `${label} doit être l’une des valeurs suivantes : ${valeurs}`,
  },
  isNotIn: {
    regex: '^${p} should not be one of the following values: (.*)$',
    traduire: (label, [valeurs]) =>
      `${label} ne doit pas faire partie des valeurs suivantes : ${valeurs}`,
  },
  matches: {
    regex: '^${p} must match (.*) regular expression$',
    traduire: (label) => `${label} n’est pas au format attendu`,
  },
  arrayMaxSize: {
    regex: '^${p} must contain no more than (\\d+) elements$',
    traduire: (label, [max]) =>
      `${label} doit contenir au plus ${max} éléments`,
  },
  arrayMinSize: {
    regex: '^${p} must contain at least (\\d+) elements$',
    traduire: (label, [min]) =>
      `${label} doit contenir au moins ${min} éléments`,
  },
  arrayUnique: {
    regex: '^${p} must contain unique elements$',
    traduire: (label) => `${label} ne doit pas contenir de doublons`,
  },
};

/** Retourne le libellé français d'un champ à partir du nom technique. */
export function libelleChamp(nomPropriete: string): string {
  return LIBELLES_CHAMPS[nomPropriete] ?? `Le champ « ${nomPropriete} »`;
}

/** Traduit un message de contrainte s'il s'agit du gabarit par défaut anglais. */
export function traduireMessageContrainte(
  cleContrainte: string,
  message: string,
  propriete: string,
): string {
  if (
    cleContrainte === 'unknownValue' ||
    cleContrainte === 'nestedValidation'
  ) {
    if (/nested property|unknown value|either object or array/i.test(message)) {
      return `Le champ « ${propriete} » doit contenir uniquement des objets JSON valides`;
    }
    return message;
  }

  const modele = MODELES[cleContrainte];
  if (!modele) {
    return message;
  }

  const p = escapeRegExp(propriete);
  for (const prefix of [p, `each value in ${p}`]) {
    const regexSource = modele.regex.replace('${p}', prefix);
    const match = message.match(new RegExp(regexSource));
    if (match) {
      return modele.traduire(libelleChamp(propriete), match.slice(1));
    }
  }

  return message;
}

/** Construit un chemin lisible pour une propriété imbriquée (ex. membres[0].role). */
function construireChemin(parent: string, courant: string): string {
  if (!parent) return courant;
  if (/^\d+$/.test(courant)) return `${parent}[${courant}]`;
  return `${parent}.${courant}`;
}

/** Extrait à plat la liste des messages d'erreur de validation traduits. */
export function extraireMessagesValidation(
  erreurs: ValidationError[],
): string[] {
  const messages: string[] = [];
  const vus = new Set<string>();

  const ajouter = (msg: string) => {
    if (msg && !vus.has(msg)) {
      vus.add(msg);
      messages.push(msg);
    }
  };

  const parcourir = (
    erreur: ValidationError,
    cheminParent: string,
    dernierChampNomme: string,
  ) => {
    const chemin = construireChemin(cheminParent, erreur.property);
    const estIndex = /^\d+$/.test(erreur.property);
    const champCourant = estIndex ? dernierChampNomme : erreur.property;
    const nomPourLibelle = estIndex ? dernierChampNomme : erreur.property;

    if (erreur.constraints) {
      for (const [cle, msg] of Object.entries(erreur.constraints)) {
        if (cle === 'whitelistValidation') {
          ajouter(
            `Le champ « ${erreur.property} » n’est pas autorisé dans cette requête`,
          );
          continue;
        }
        ajouter(traduireMessageContrainte(cle, msg, nomPourLibelle));
      }
    }

    if (erreur.children?.length) {
      for (const enfant of erreur.children) {
        parcourir(enfant, chemin, champCourant);
      }
    }
  };

  for (const erreur of erreurs) {
    parcourir(erreur, '', erreur.property);
  }

  return messages;
}

/** Fabrique l'exception HTTP renvoyée par ValidationPipe, avec messages en français. */
export function exceptionValidation(
  errors: ValidationError[],
): BadRequestException {
  const messages = extraireMessagesValidation(errors);
  return new BadRequestException(
    messages.length > 0
      ? messages
      : ['Les données envoyées ne sont pas valides'],
  );
}

export const OPTIONS_PIPE_VALIDATION: ValidationPipeOptions = {
  whitelist: true,
  transform: true,
  exceptionFactory: exceptionValidation,
};

/** ValidationPipe partagé entre le bootstrap de production et les tests e2e. */
export function buildValidationPipe(): ValidationPipe {
  return new ValidationPipe(OPTIONS_PIPE_VALIDATION);
}
