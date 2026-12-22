import { Classe, Matiere } from "./structure";

export type JourSemaine =
  | "LUNDI"
  | "MARDI"
  | "MERCREDI"
  | "JEUDI"
  | "VENDREDI"
  | "SAMEDI";

export const JOURS: { code: JourSemaine; label: string }[] = [
  { code: "LUNDI", label: "Lundi" },
  { code: "MARDI", label: "Mardi" },
  { code: "MERCREDI", label: "Mercredi" },
  { code: "JEUDI", label: "Jeudi" },
  { code: "VENDREDI", label: "Vendredi" },
  { code: "SAMEDI", label: "Samedi" },
];

export interface ProfesseurRef {
  id: string;
  nom: string;
  prenom: string;
}

export interface Creneau {
  id: string;
  etablissementId: string;
  classeId: string;
  matiereId: string;
  professeurId: string | null;
  jour: JourSemaine;
  heureDebut: string; // HH:mm
  heureFin: string; // HH:mm
  salle: string | null;
  classe: Classe;
  matiere: Matiere;
  professeur: ProfesseurRef | null;
}

export type CreneauPayload = {
  classeId: string;
  matiereId: string;
  professeurId?: string | null;
  jour: JourSemaine;
  heureDebut: string;
  heureFin: string;
  salle?: string | null;
};
