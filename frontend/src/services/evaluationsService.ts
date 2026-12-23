import { del, get, patch, post } from "./api";
import { Classe, Matiere } from "../types/structure";
import {
  CreateEvaluationPayload,
  EleveRef,
  Evaluation,
  Note,
  NoteSaisiePayload,
  Periode,
  TypeEvaluation,
} from "../types/evaluations";

export interface EvaluationFilters {
  classeId?: string;
  matiereId?: string;
  periode?: Periode;
  numeroPeriode?: number;
}

export interface NoteFilters {
  evaluationId?: string;
  eleveId?: string;
}

const buildQuery = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : "";
};

export const getEvaluations = (
  filters: EvaluationFilters = {},
): Promise<Evaluation[]> => get<Evaluation[]>(`/evaluation${buildQuery(filters)}`);

export const createEvaluation = (
  payload: CreateEvaluationPayload,
): Promise<Evaluation> => post<CreateEvaluationPayload, Evaluation>("/evaluation", payload);

export const updateEvaluation = (
  id: string,
  payload: Partial<CreateEvaluationPayload>,
): Promise<Evaluation> =>
  patch<Partial<CreateEvaluationPayload>, Evaluation>(`/evaluation/${id}`, payload);

export const deleteEvaluation = (id: string): Promise<void> =>
  del<void>(`/evaluation/${id}`);

export const getNotes = (filters: NoteFilters = {}): Promise<Note[]> =>
  get<Note[]>(`/note${buildQuery(filters)}`);

export const bulkSaveNotes = (
  evaluationId: string,
  notes: NoteSaisiePayload[],
): Promise<{ count: number; notes: Note[] }> =>
  post<{ evaluationId: string; notes: NoteSaisiePayload[] }, { count: number; notes: Note[] }>(
    "/note/bulk",
    { evaluationId, notes },
  );

export const getClasses = (): Promise<Classe[]> => get<Classe[]>("/classe");

export const getMatieres = (): Promise<Matiere[]> => get<Matiere[]>("/matiere");

export const getElevesByClasse = (classeId: string): Promise<EleveRef[]> =>
  get<{ data: EleveRef[] }>(
    `/eleve${buildQuery({ classeId, limit: 100, statutInscription: "INSCRIT" })}`,
  ).then((res) => res.data ?? []);

export interface UtilisateurRef {
  id: string;
  nom: string;
  prenom: string;
  role: string;
}

export const getProfesseurs = (): Promise<UtilisateurRef[]> =>
  get<UtilisateurRef[]>("/utilisateur").then((users) =>
    users.filter((u) => u.role === "PROFESSEUR"),
  );
