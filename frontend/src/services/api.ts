import {
  erreurDepuisReponseHttp,
  lireJsonOuNull,
  MESSAGE_RESEAU_FR,
} from "./erreurs";

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3000";

export {
  MESSAGE_RESEAU_FR,
  extraireMessageDepuisReponse,
  normaliserErreurAffichee,
  traduireMessageTechnique,
} from "./erreurs";

async function fetchEnFrancais(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error(MESSAGE_RESEAU_FR);
  }
}

async function request<TResponse>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  endpoint: string,
  payload?: unknown,
  requiresAuth = true
): Promise<TResponse> {
  const headers: HeadersInit = { "Content-Type": "application/json" };

  if (requiresAuth) {
    const token = localStorage.getItem("token");
    if (!token) throw new Error("Authentification requise. Veuillez vous connecter.");
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetchEnFrancais(`${API_URL}${endpoint}`, {
    method,
    headers,
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });

  if (!res.ok) {
    if (res.status === 401) localStorage.removeItem("token");
    throw await erreurDepuisReponseHttp(res);
  }

  return (await lireJsonOuNull<TResponse>(res)) as TResponse;
}

export const get = <T>(endpoint: string, requiresAuth = true) =>
  request<T>("GET", endpoint, undefined, requiresAuth);

export const post = <TPayload, TResponse>(endpoint: string, payload: TPayload, requiresAuth = true) =>
  request<TResponse>("POST", endpoint, payload, requiresAuth);

export const patch = <TPayload, TResponse>(endpoint: string, payload: TPayload, requiresAuth = true) =>
  request<TResponse>("PATCH", endpoint, payload, requiresAuth);

export async function upload<TResponse>(endpoint: string, formData: FormData): Promise<TResponse> {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("Authentification requise. Veuillez vous connecter.");

  const res = await fetchEnFrancais(`${API_URL}${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (!res.ok) {
    if (res.status === 401) localStorage.removeItem("token");
    throw await erreurDepuisReponseHttp(res);
  }
  return (await lireJsonOuNull<TResponse>(res)) as TResponse;
}

export async function del<TResponse>(endpoint: string, requiresAuth: boolean = true): Promise<TResponse> {
  const headers: HeadersInit = {};
  if (requiresAuth) {
    const token = localStorage.getItem("token");
    if (!token) throw new Error("Authentification requise. Veuillez vous connecter.");
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetchEnFrancais(`${API_URL}${endpoint}`, { method: "DELETE", headers });
  if (!res.ok) {
    if (res.status === 401) localStorage.removeItem("token");
    throw await erreurDepuisReponseHttp(res);
  }
  return (await lireJsonOuNull<TResponse>(res)) as TResponse;
}
