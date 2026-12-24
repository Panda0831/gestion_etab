import { get } from "./api";
import { Note } from "../types/evaluations";
import { Classe } from "../types/structure";

export interface Enfant {
  id: string;
  matricule: string;
  classeId: string | null;
  utilisateur: { id: string; nom: string; prenom: string };
  classe?: Classe | null;
}

export const getMesEnfants = (): Promise<Enfant[]> =>
  get<Enfant[]>("/eleve/mes-enfants");

export const getMesNotes = (eleveId?: string): Promise<Note[]> =>
  get<Note[]>(
    `/note${eleveId ? `?eleveId=${encodeURIComponent(eleveId)}` : ""}`,
  );
