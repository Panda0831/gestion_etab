import { vi } from "vitest";
import type { User } from "../../types/auth";

export const professeurLike: User = {
  id: "u-prof-1",
  nom: "Rakoto",
  prenom: "Jean",
  email: "jean.rakoto@ecole.mg",
  role: "PROFESSEUR",
  etablissement: { id: "etab-1", nom: "Lycée Test" },
};

export const jsonResponse = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  }) as unknown as Response;

export const mockFetch = (
  handler: (input: string, init?: RequestInit) => Response | Promise<Response>,
) => vi.stubGlobal("fetch", vi.fn(handler));
