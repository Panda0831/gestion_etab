import { del, get, post } from "./api";
import { Bulletin, GenererBulletinsPayload } from "../types/bulletin";
import { Classe } from "../types/structure";

const API_URL = "http://localhost:3000";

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
  if (!token) throw new Error("Authentification requise.");

  const res = await fetch(`${API_URL}/bulletin/${id}/pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `Erreur ${res.status}`);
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
