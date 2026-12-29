import type { Classe } from "./structureScolaire";

export type Role = "DIRECTEUR" | "SECRETAIRE" | "COMPTABLE" | "PROFESSEUR" | "ELEVE" | "PARENT";

export interface Etablissement {
  id: string;
  nom: string;
}

export interface User {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  role: Role;
  etablissementId?: string;
  telephone?: string | null;
  actif?: boolean;
  etablissement?: Etablissement | string;
}

export interface LoginPayload {
  email: string;
  password: string;
  etablissementId?: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  motDePasse?: string;
  nom: string;
  prenom: string;
  telephone?: string;
  role: Role;
  etablissementId: string;
}

export interface ParentPayload {
  utilisateurId: string;
  profession?: string;
}

export interface ElevePayload {
  utilisateurId: string;
  classeId?: string;
  parentId?: string;
  dateNaissance?: string;
  lieuNaissance?: string;
  sexe?: "M" | "F";
  /** Généré côté serveur : toute valeur envoyée à la création publique est ignorée. */
  matricule?: string;
}

export interface Eleve {
  id: string;
  utilisateurId: string;
  classeId: string | null;
  parentId?: string | null;
  matricule: string;
  dateNaissance: string;
  lieuNaissance: string;
  sexe: "M" | "F";
  statutInscription: string;
  motifRefus?: string | null;
  utilisateur?: User;
  classe?: Classe | null;
  parent?: { id: string } | null;
}
