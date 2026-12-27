import { vi } from "vitest";
import type { User } from "../types/auth";

export const directeur: User = {
  id: "u-dir",
  nom: "Rakoto",
  prenom: "Jean",
  email: "directeur@etab.mg",
  role: "DIRECTEUR",
  etablissement: { id: "etab-1", nom: "Lycée Test" },
};

export const eleve: User = {
  id: "u-eleve",
  nom: "Dupont",
  prenom: "Alice",
  email: "eleve@etab.mg",
  role: "ELEVE",
  etablissement: { id: "etab-1", nom: "Lycée Test" },
};

export const jsonResponse = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  }) as unknown as Response;

export const mockFetch = (handler: (input: string, init?: RequestInit) => Response | Promise<Response>) =>
  vi.stubGlobal("fetch", vi.fn(handler));
