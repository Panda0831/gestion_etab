import { BadRequestException } from '@nestjs/common';
import { Sexe } from '@prisma/client';
import { isUUID } from 'class-validator';

export const BOM_UTF8 = '\uFEFF';
export const SEPARATEUR_EXPORT_CSV = ';';
export const MAX_LIGNES_IMPORT_CSV = 1000;
export const TAILLE_MAX_FICHIER_CSV = 2 * 1024 * 1024;

export const COLONNES_CSV_ELEVE = [
  'matricule',
  'nom',
  'prenom',
  'email',
  'dateNaissance',
  'lieuNaissance',
  'sexe',
  'telephone',
  'classeId',
  'classe',
  'statutInscription',
] as const;

export interface ElevePourExportCsv {
  matricule: string;
  classeId?: string | null;
  dateNaissance?: Date | null;
  lieuNaissance?: string | null;
  sexe?: Sexe | string | null;
  statutInscription: string;
  utilisateur: {
    nom: string;
    prenom: string;
    email: string;
    telephone?: string | null;
  };
  classe?: { nom: string } | null;
}

export interface LigneImportCsv {
  /** Numéro de la première ligne physique occupée par l'enregistrement dans le fichier (1-based). */
  ligne: number;
  /** Valeurs indexées par nom de colonne canonique (seules les colonnes présentes à l'en-tête figurent ici). */
  valeurs: Record<string, string>;
}

export interface DonneesLigneEleveCsv {
  nom: string;
  prenom: string;
  email: string;
  dateNaissanceIso?: string;
  lieuNaissance?: string;
  sexe?: Sexe;
  telephone?: string;
  classeId?: string;
  classeNom?: string;
}

interface EnregistrementBrut {
  ligne: number;
  champs: string[];
}

const ALIAS_COLONNES: Record<string, string> = {
  matricule: 'matricule',
  nom: 'nom',
  prenom: 'prenom',
  email: 'email',
  mail: 'email',
  courriel: 'email',
  adressemail: 'email',
  emaileleve: 'email',
  datenaissance: 'dateNaissance',
  datedenaissance: 'dateNaissance',
  naissance: 'dateNaissance',
  lieunaissance: 'lieuNaissance',
  lieudenaissance: 'lieuNaissance',
  sexe: 'sexe',
  genre: 'sexe',
  telephone: 'telephone',
  tel: 'telephone',
  telephoneeleve: 'telephone',
  classeid: 'classeId',
  idclasse: 'classeId',
  classe: 'classe',
  nomclasse: 'classe',
  libelleclasse: 'classe',
  statutinscription: 'statutInscription',
  statut: 'statutInscription',
};

const CARACTERES_FORMULE = ['=', '+', '-', '@'];
const REGEX_EMAIL_SIMPLE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Neutralise l'injection de formule dans un tableur (Excel, LibreOffice, Google Sheets).
 */
export function protegerFormuleCsv(valeur: string): string {
  const debut = valeur.trimStart();
  if (debut.length > 0 && CARACTERES_FORMULE.includes(debut[0])) {
    return `'${valeur}`;
  }
  return valeur;
}

/** Échappe un champ CSV (RFC 4180, séparateur `;`) avec protection anti-formule. */
export function echapperChampCsv(
  valeur: string | null | undefined,
  separateur: string = SEPARATEUR_EXPORT_CSV,
): string {
  const texte = protegerFormuleCsv(valeur ?? '');
  if (
    texte.includes('"') ||
    texte.includes(separateur) ||
    texte.includes('\r') ||
    texte.includes('\n')
  ) {
    return `"${texte.replace(/"/g, '""')}"`;
  }
  return texte;
}

export function formaterDateCsv(date: Date | null | undefined): string {
  return date ? date.toISOString().slice(0, 10) : '';
}

/** Génère un fichier CSV UTF-8 (BOM + `;` + fins de ligne CRLF) ré-importable. */
export function genererCsvEleves(eleves: ElevePourExportCsv[]): string {
  const lignes: string[] = [COLONNES_CSV_ELEVE.join(SEPARATEUR_EXPORT_CSV)];

  for (const eleve of eleves) {
    const cellules = [
      eleve.matricule,
      eleve.utilisateur?.nom ?? '',
      eleve.utilisateur?.prenom ?? '',
      eleve.utilisateur?.email ?? '',
      formaterDateCsv(eleve.dateNaissance),
      eleve.lieuNaissance ?? '',
      eleve.sexe ?? '',
      eleve.utilisateur?.telephone ?? '',
      eleve.classeId ?? '',
      eleve.classe?.nom ?? '',
      eleve.statutInscription,
    ];
    lignes.push(
      cellules.map((c) => echapperChampCsv(c)).join(SEPARATEUR_EXPORT_CSV),
    );
  }

  return `${BOM_UTF8}${lignes.join('\r\n')}\r\n`;
}

/** Construit un nom de fichier ASCII sûr pour l'en-tête `Content-Disposition`. */
export function construireNomFichierCsv(partieClasse?: string | null): string {
  const brut = (partieClasse ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 80);
  return brut ? `eleves-${brut}.csv` : 'eleves-tous.csv';
}

function estFinDeLigne(texte: string, index: number): boolean {
  return texte[index] === '\n' || texte[index] === '\r';
}

/**
 * Détecte `;` ou `,` comme séparateur en choisissant celui qui produit le plus de colonnes
 * sur le premier enregistrement non vide (ignore ainsi les virgules à l'intérieur de guillemets).
 */
export function detecterSeparateurCsv(texteSansBom: string): string {
  const avecPointVirgule = decouperEnregistrementsCsv(texteSansBom, ';');
  const avecVirgule = decouperEnregistrementsCsv(texteSansBom, ',');
  const nbSemi = avecPointVirgule[0]?.champs.length ?? 0;
  const nbVirg = avecVirgule[0]?.champs.length ?? 0;
  return nbVirg > nbSemi ? ',' : SEPARATEUR_EXPORT_CSV;
}

/** Découpe le texte en enregistrements (champs + numéro de ligne physique de départ). */
export function decouperEnregistrementsCsv(
  texteSansBom: string,
  separateur: string,
): EnregistrementBrut[] {
  const enregistrements: EnregistrementBrut[] = [];
  let champs: string[] = [];
  let champ = '';
  type EtatChamp = 'debut' | 'non_quote' | 'quote' | 'fin_quote';
  let etat: EtatChamp = 'debut';
  let ligneCourante = 1;
  let ligneDebutEnregistrement = 1;

  const pousserChamp = () => {
    champs.push(champ);
    champ = '';
    etat = 'debut';
  };

  const pousserEnregistrement = () => {
    pousserChamp();
    if (champs.some((c) => c.trim().length > 0)) {
      enregistrements.push({ ligne: ligneDebutEnregistrement, champs });
    }
    champs = [];
  };

  let i = 0;
  while (i < texteSansBom.length) {
    const c = texteSansBom[i];

    if (etat === 'quote') {
      if (c === '"') {
        if (texteSansBom[i + 1] === '"') {
          champ += '"';
          i += 2;
          continue;
        }
        etat = 'fin_quote';
        i++;
        continue;
      }
      champ += c;
      if (c === '\n') {
        ligneCourante++;
      } else if (c === '\r') {
        if (texteSansBom[i + 1] !== '\n') ligneCourante++;
      }
      i++;
      continue;
    }

    if (etat === 'debut' && c === '"') {
      etat = 'quote';
      i++;
      continue;
    }

    if (c === separateur) {
      pousserChamp();
      i++;
      continue;
    }

    if (estFinDeLigne(texteSansBom, i)) {
      pousserEnregistrement();
      if (c === '\r' && texteSansBom[i + 1] === '\n') {
        i += 2;
      } else {
        i += 1;
      }
      ligneCourante++;
      ligneDebutEnregistrement = ligneCourante;
      continue;
    }

    if (etat === 'fin_quote') {
      if (c === ' ' || c === '\t') {
        i++;
        continue;
      }
      champ += c;
      etat = 'non_quote';
      i++;
      continue;
    }

    champ += c;
    if (etat === 'debut' && c.trim().length > 0) {
      etat = 'non_quote';
    }
    i++;
  }

  if (champ.length > 0 || champs.length > 0 || etat !== 'debut') {
    pousserEnregistrement();
  }

  return enregistrements;
}

function normaliserEntete(entete: string): string {
  return entete
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Parse un fichier CSV d'élèves et valide la présence des colonnes `nom`, `prenom`, `email`
 * ainsi que le volume de lignes (1 à 1000 lignes de données).
 */
export function analyserCsvEleves(contenuBrut: string): LigneImportCsv[] {
  const contenu = contenuBrut.startsWith(BOM_UTF8)
    ? contenuBrut.slice(BOM_UTF8.length)
    : contenuBrut;

  if (!contenu.trim()) {
    throw new BadRequestException('Le fichier CSV est vide');
  }

  const separateur = detecterSeparateurCsv(contenu);
  const enregistrements = decouperEnregistrementsCsv(contenu, separateur);
  if (enregistrements.length === 0) {
    throw new BadRequestException('Le fichier CSV est vide');
  }

  const enteteBrut = enregistrements[0];
  const colonnesCanoniques: Array<string | null> = [];
  const dejaVus = new Set<string>();

  for (const entete of enteteBrut.champs) {
    const normalise = normaliserEntete(entete);
    const canonique = ALIAS_COLONNES[normalise] ?? null;
    if (canonique) {
      if (dejaVus.has(canonique)) {
        throw new BadRequestException(
          `Colonne en double dans l'en-tête du CSV : ${canonique}`,
        );
      }
      dejaVus.add(canonique);
    }
    colonnesCanoniques.push(canonique);
  }

  const obligatoiresManquantes = ['nom', 'prenom', 'email'].filter(
    (col) => !dejaVus.has(col),
  );
  if (obligatoiresManquantes.length > 0) {
    throw new BadRequestException(
      `Colonnes obligatoires manquantes dans le CSV : ${obligatoiresManquantes.join(', ')}`,
    );
  }

  const donnees = enregistrements.slice(1);
  if (donnees.length === 0) {
    throw new BadRequestException(
      'Le fichier CSV ne contient aucune ligne d’élève à importer',
    );
  }
  if (donnees.length > MAX_LIGNES_IMPORT_CSV) {
    throw new BadRequestException(
      `Le fichier CSV dépasse la limite de ${MAX_LIGNES_IMPORT_CSV} lignes par import`,
    );
  }

  return donnees.map((enr) => {
    const valeurs: Record<string, string> = {};
    for (let idx = 0; idx < colonnesCanoniques.length; idx++) {
      const canonique = colonnesCanoniques[idx];
      if (canonique !== null) {
        valeurs[canonique] = enr.champs[idx] ?? '';
      }
    }
    return { ligne: enr.ligne, valeurs };
  });
}

function validerEtConvertirDateIso(valeur: string): string {
  const texte = valeur.trim();
  let annee: number;
  let mois: number;
  let jour: number;

  const matchIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte);
  const matchFr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texte);

  if (matchIso) {
    annee = Number(matchIso[1]);
    mois = Number(matchIso[2]);
    jour = Number(matchIso[3]);
  } else if (matchFr) {
    jour = Number(matchFr[1]);
    mois = Number(matchFr[2]);
    annee = Number(matchFr[3]);
  } else {
    throw new BadRequestException(
      'La date de naissance doit être au format AAAA-MM-JJ ou JJ/MM/AAAA',
    );
  }

  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (
    annee < 1900 ||
    date.getUTCFullYear() !== annee ||
    date.getUTCMonth() !== mois - 1 ||
    date.getUTCDate() !== jour
  ) {
    throw new BadRequestException('La date de naissance est invalide');
  }

  return `${String(annee).padStart(4, '0')}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

/**
 * Valide et nettoie les champs scalaires d'une ligne d'import (messages en français).
 * Les colonnes `matricule` et `statutInscription` du CSV sont volontairement ignorées.
 */
export function validerLigneImportCsv(
  valeurs: Record<string, string>,
): DonneesLigneEleveCsv {
  const nom = (valeurs.nom ?? '').trim();
  const prenom = (valeurs.prenom ?? '').trim();
  const email = (valeurs.email ?? '').trim();

  if (!nom) {
    throw new BadRequestException('Le nom est obligatoire');
  }
  if (nom.length > 100) {
    throw new BadRequestException('Le nom ne doit pas dépasser 100 caractères');
  }
  if (!prenom) {
    throw new BadRequestException('Le prénom est obligatoire');
  }
  if (prenom.length > 100) {
    throw new BadRequestException(
      'Le prénom ne doit pas dépasser 100 caractères',
    );
  }
  if (!email) {
    throw new BadRequestException('L’email est obligatoire');
  }
  if (email.length > 255 || !REGEX_EMAIL_SIMPLE.test(email)) {
    throw new BadRequestException(`L’email « ${email} » n’est pas valide`);
  }

  const resultat: DonneesLigneEleveCsv = { nom, prenom, email };

  const dateBrute = (valeurs.dateNaissance ?? '').trim();
  if (dateBrute) {
    resultat.dateNaissanceIso = validerEtConvertirDateIso(dateBrute);
  }

  const lieu = (valeurs.lieuNaissance ?? '').trim();
  if (lieu) {
    if (lieu.length > 255) {
      throw new BadRequestException(
        'Le lieu de naissance ne doit pas dépasser 255 caractères',
      );
    }
    resultat.lieuNaissance = lieu;
  }

  const sexeBrut = (valeurs.sexe ?? '').trim().toUpperCase();
  if (sexeBrut) {
    if (sexeBrut !== Sexe.M && sexeBrut !== Sexe.F) {
      throw new BadRequestException('Le sexe doit être M ou F');
    }
    resultat.sexe = sexeBrut as Sexe;
  }

  const telephone = (valeurs.telephone ?? '').trim();
  if (telephone) {
    if (telephone.length > 20) {
      throw new BadRequestException(
        'Le numéro de téléphone ne doit pas dépasser 20 caractères',
      );
    }
    resultat.telephone = telephone;
  }

  const classeId = (valeurs.classeId ?? '').trim();
  if (classeId) {
    if (!isUUID(classeId)) {
      throw new BadRequestException(
        'L’identifiant de classe (classeId) n’est pas un UUID valide',
      );
    }
    resultat.classeId = classeId;
  }

  const classeNom = (valeurs.classe ?? '').trim();
  if (classeNom) {
    if (classeNom.length > 100) {
      throw new BadRequestException(
        'Le nom de la classe ne doit pas dépasser 100 caractères',
      );
    }
    resultat.classeNom = classeNom;
  }

  return resultat;
}
