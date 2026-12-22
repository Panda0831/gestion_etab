import { del, get, patch, post } from "./api";
import { Classe, Matiere } from "../types/structure";
import { Creneau, CreneauPayload, JourSemaine } from "../types/emploiDuTemps";

export interface CreneauFilters {
  classeId?: string;
  professeurId?: string;
  jour?: JourSemaine;
}

export const getCreneaux = (filters: CreneauFilters = {}): Promise<Creneau[]> => {
  const params = new URLSearchParams();
  if (filters.classeId) params.set("classeId", filters.classeId);
  if (filters.professeurId) params.set("professeurId", filters.professeurId);
  if (filters.jour) params.set("jour", filters.jour);
  const query = params.toString();
  return get<Creneau[]>(`/emploi-du-temps${query ? `?${query}` : ""}`);
};

export const createCreneau = (payload: CreneauPayload): Promise<Creneau> =>
  post<CreneauPayload, Creneau>("/emploi-du-temps", payload);

export const updateCreneau = (
  id: string,
  payload: Partial<CreneauPayload>,
): Promise<Creneau> =>
  patch<Partial<CreneauPayload>, Creneau>(`/emploi-du-temps/${id}`, payload);

export const deleteCreneau = (id: string): Promise<void> =>
  del<void>(`/emploi-du-temps/${id}`);

export const getClasses = (): Promise<Classe[]> => get<Classe[]>("/classe");

export const getMatieres = (): Promise<Matiere[]> =>
  get<Matiere[]>("/matiere");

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

export const getEleveByUser = (userId: string): Promise<{ classeId: string | null } | null> =>
  get<{ classeId: string | null } | null>(`/eleve/user/${userId}`);
