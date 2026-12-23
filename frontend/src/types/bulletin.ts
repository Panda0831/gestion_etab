import { Periode } from "./evaluations";

export interface BulletinDetail {
  id: string;
  bulletinId: string;
  noteId: string;
  moyenneMatiere?: number | string | null;
  coefficient?: number | string | null;
  note: {
    id: string;
    valeur: number | string;
    appreciation?: string | null;
    evaluation: {
      id: string;
      titre: string;
      type: string;
      coefficient: number | string;
      periode: Periode;
      numeroPeriode: number;
      matiereId: string;
      matiere: { id: string; nom: string; coefficient: number | string };
    };
  };
}

export interface Bulletin {
  id: string;
  eleveId: string;
  periode: Periode;
  numeroPeriode: number;
  anneeScolaire: string;
  moyenneGenerale?: number | string | null;
  rang?: number | null;
  mention?: string | null;
  dateGeneration: string;
  fichierPdf?: string | null;
  eleve: {
    id: string;
    matricule: string;
    utilisateur: { id: string; nom: string; prenom: string; email?: string };
  };
  details: BulletinDetail[];
}

export interface GenererBulletinsPayload {
  classeId: string;
  periode: Periode;
  numeroPeriode: number;
  anneeScolaire: string;
}
