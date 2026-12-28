import { API_URL, del, get, post } from "./api";
import { MESSAGE_RESEAU_FR, erreurDepuisReponseHttp } from "./erreurs";
import { Bulletin, GenererBulletinsPayload } from "../types/bulletin";
import { Classe } from "../types/structure";

export const getBulletins = (): Promise<Bulletin[]> => get<Bulletin[]>("/bulletin");

export const getBulletin = (id: string): Promise<Bulletin> =>
  get<Bulletin>(`/bulletin/${id}`);

export const genererBulletins = (
  payload: GenererBulletinsPayload,
): Promise<{ count: number; bulletins: Bulletin[] }> =>
  post<GenererBulletinsPayload, { count: number; bulletins: Bulletin[] }>(
    "/bulletin/generer",
    payload,
  );

export const deleteBulletin = (id: string): Promise<void> =>
  del<void>(`/bulletin/${id}`);

export const getClasses = (): Promise<Classe[]> => get<Classe[]>("/classe");

export const downloadBulletinPdf = async (
  id: string,
  filename: string,
): Promise<void> => {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("Authentification requise. Veuillez vous connecter.");

  let res: Response;
  try {
    res = await fetch(`${API_URL}/bulletin/${id}/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error(MESSAGE_RESEAU_FR);
  }

  if (!res.ok) {
    if (res.status === 401) localStorage.removeItem("token");
    throw await erreurDepuisReponseHttp(
      res,
      "Impossible de télécharger le bulletin PDF.",
    );
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
