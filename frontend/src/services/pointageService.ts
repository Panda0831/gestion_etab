import { del, get, patch, post } from "./api";
import { PaginatedResponse } from "../types/type";

export type StatutPointage = "PRESENT" | "ABSENT" | "RETARD";

export interface ProfesseurPointageResume {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  role?: string;
  telephone?: string | null;
  etablissementId?: string;
  actif?: boolean;
}

export interface Pointage {
  id: string;
  professeurId: string;
  datePointage: string;
  heureArrivee: string | null;
  heureDepart: string | null;
  statut: StatutPointage;
  createdAt?: string;
  updatedAt?: string;
  professeur?: ProfesseurPointageResume;
}

export interface FiltresPointage {
  date?: string;
  dateDebut?: string;
  dateFin?: string;
  professeurId?: string;
  statut?: StatutPointage | "";
  page?: number;
  limit?: number;
}

export interface CreatePointagePayload {
  professeurId: string;
  datePointage: string;
  heureArrivee?: string;
  heureDepart?: string;
  statut?: StatutPointage | "";
}

export interface UpdatePointagePayload {
  datePointage?: string;
  heureArrivee?: string | null;
  heureDepart?: string | null;
  statut?: StatutPointage | "";
}

export const STATUTS_POINTAGE: { value: StatutPointage; label: string }[] = [
  { value: "PRESENT", label: "Présent" },
  { value: "RETARD", label: "En retard" },
  { value: "ABSENT", label: "Absent" },
];

/** Construit la query string des filtres pointage (renvoie "" si aucun filtre). */
export const construireQueryPointage = (filtres: FiltresPointage = {}): string => {
  const params = new URLSearchParams();
  if (filtres.date) params.set("date", filtres.date);
  if (filtres.dateDebut) params.set("dateDebut", filtres.dateDebut);
  if (filtres.dateFin) params.set("dateFin", filtres.dateFin);
  if (filtres.professeurId) params.set("professeurId", filtres.professeurId);
  if (filtres.statut) params.set("statut", filtres.statut);
  if (typeof filtres.page === "number" && Number.isFinite(filtres.page) && filtres.page >= 1) {
    params.set("page", String(filtres.page));
  }
  if (typeof filtres.limit === "number" && Number.isFinite(filtres.limit) && filtres.limit >= 1) {
    params.set("limit", String(filtres.limit));
  }
  const chaine = params.toString();
  return chaine ? `?${chaine}` : "";
};

/**
 * Nettoie un payload de création : les chaînes vides sont omises pour ne pas
 * déclencher de rejet `@IsDateString` côté API, et `statut` vide n'est pas envoyé.
 */
export const nettoyerCreationPointage = (
  payload: CreatePointagePayload,
): Record<string, unknown> => {
  const corps: Record<string, unknown> = {
    professeurId: payload.professeurId,
    datePointage: payload.datePointage,
  };
  if (payload.heureArrivee) corps.heureArrivee = payload.heureArrivee;
  if (payload.heureDepart) corps.heureDepart = payload.heureDepart;
  if (payload.statut) corps.statut = payload.statut;
  return corps;
};

/**
 * Nettoie un payload de modification : `undefined` et `""` sont omis (champ non
 * modifié), `null` est conservé pour effacer explicitement une heure en base.
 */
export const nettoyerModificationPointage = (
  payload: UpdatePointagePayload,
): Record<string, unknown> => {
  const corps: Record<string, unknown> = {};
  if (payload.datePointage) corps.datePointage = payload.datePointage;
  if (payload.heureArrivee === null) {
    corps.heureArrivee = null;
  } else if (payload.heureArrivee) {
    corps.heureArrivee = payload.heureArrivee;
  }
  if (payload.heureDepart === null) {
    corps.heureDepart = null;
  } else if (payload.heureDepart) {
    corps.heureDepart = payload.heureDepart;
  }
  if (payload.statut) corps.statut = payload.statut;
  return corps;
};

export const pointerMonArrivee = (): Promise<Pointage> =>
  post<Record<string, never>, Pointage>("/pointage/moi/arrivee", {});

export const pointerMonDepart = (): Promise<Pointage> =>
  post<Record<string, never>, Pointage>("/pointage/moi/depart", {});

export const getMonPointage = (
  filtres: FiltresPointage = {},
): Promise<PaginatedResponse<Pointage>> =>
  get<PaginatedResponse<Pointage>>(`/pointage/moi${construireQueryPointage(filtres)}`);

export const getPointages = (
  filtres: FiltresPointage = {},
): Promise<PaginatedResponse<Pointage>> =>
  get<PaginatedResponse<Pointage>>(`/pointage${construireQueryPointage(filtres)}`);

export const getPointagesParProfesseur = (
  professeurId: string,
  filtres: FiltresPointage = {},
): Promise<PaginatedResponse<Pointage>> =>
  get<PaginatedResponse<Pointage>>(
    `/pointage/professeur/${encodeURIComponent(professeurId)}${construireQueryPointage(filtres)}`,
  );

export const getPointageParId = (id: string): Promise<Pointage> =>
  get<Pointage>(`/pointage/${encodeURIComponent(id)}`);

export const createPointage = (payload: CreatePointagePayload): Promise<Pointage> =>
  post<Record<string, unknown>, Pointage>(
    "/pointage",
    nettoyerCreationPointage(payload),
  );

export const updatePointage = (
  id: string,
  payload: UpdatePointagePayload,
): Promise<Pointage> =>
  patch<Record<string, unknown>, Pointage>(
    `/pointage/${encodeURIComponent(id)}`,
    nettoyerModificationPointage(payload),
  );

export const deletePointage = (id: string): Promise<Pointage> =>
  del<Pointage>(`/pointage/${encodeURIComponent(id)}`);

/** Liste des professeurs de l’établissement pour alimenter le sélecteur du pointage. */
export const getProfesseursPointage = (): Promise<ProfesseurPointageResume[]> =>
  get<ProfesseurPointageResume[]>("/utilisateur?role=PROFESSEUR");
