export type TypeEvaluation =
  | "DEVOIR"
  | "EXAMEN"
  | "RATTRAPAGE"
  | "TP"
  | "CONTROLE";

export type Periode = "BIMESTRE" | "TRIMESTRE" | "SEMESTRE" | "ANNUEL";

export const TYPES_EVALUATION: TypeEvaluation[] = [
  "DEVOIR",
  "CONTROLE",
  "TP",
  "EXAMEN",
  "RATTRAPAGE",
];

export const PERIODES: Periode[] = [
  "BIMESTRE",
  "TRIMESTRE",
  "SEMESTRE",
  "ANNUEL",
];

export interface Evaluation {
  id: string;
  titre: string;
  type: TypeEvaluation;
  coefficient: number;
  periode: Periode;
  numeroPeriode: number;
  dateEvaluation: string;
  matiereId: string;
  classeId: string;
  professeurId: string;
  matiere?: { id: string; nom: string; code?: string };
  classe?: {
    id: string;
    nom: string;
    anneeScolaire: string;
    niveau?: { id: string; nom: string };
  };
  professeur?: { id: string; nom: string; prenom: string };
  notes?: Note[];
}

export interface Note {
  id: string;
  evaluationId: string;
  eleveId: string;
  valeur: number;
  appreciation?: string | null;
  dateSaisie: string;
  eleve?: {
    id: string;
    matricule: string;
    utilisateur: { id: string; nom: string; prenom: string; email?: string };
  };
}

export interface CreateEvaluationPayload {
  titre: string;
  type: TypeEvaluation;
  matiereId: string;
  classeId: string;
  professeurId?: string;
  coefficient: number;
  periode: Periode;
  numeroPeriode: number;
  dateEvaluation: string;
}

export interface NoteSaisiePayload {
  eleveId: string;
  valeur: number;
  appreciation?: string;
}

export interface EleveRef {
  id: string;
  matricule: string;
  classeId: string;
  utilisateur: { id: string; nom: string; prenom: string };
}
