import { beforeEach, describe, expect, it, vi } from "vitest";
import { del, extraireNomFichierContentDisposition, get, patch, post, telechargerFichier, upload } from "./api";
import { connectMessagerieSocket } from "./socket";
import { jsonResponse, mockFetch } from "../test/fixtures";

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => ({ id: "socket-1" })),
}));
import { io } from "socket.io-client";

describe("services/api", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(io).mockClear();
  });

  it("joint le JWT Bearer et transmet le corps JSON sur un POST", async () => {
    localStorage.setItem("token", "jwt-123");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: "1" }, 201));
    vi.stubGlobal("fetch", fetchMock);

    const result = await post<{ nom: string }, { id: string }>("/classe", { nom: "Terminale A" });

    expect(result).toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledWith("http://localhost:3000/classe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer jwt-123",
      },
      body: JSON.stringify({ nom: "Terminale A" }),
    });
  });

  it("refuse un appel authentifié sans token et expose les erreurs de validation", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(get("/eleve")).rejects.toThrow(/Authentification requise/);
    expect(fetchMock).not.toHaveBeenCalled();

    localStorage.setItem("token", "jwt-123");
    fetchMock.mockResolvedValue(
      jsonResponse({ message: ["Le montant doit être positif"] }, 400),
    );
    await expect(patch("/transaction-financiere/1", {})).rejects.toThrow(
      "Le montant doit être positif",
    );
  });

  it("supprime le token et laisse passer les routes publiques sur 401", async () => {
    localStorage.setItem("token", "jwt-expire");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ message: "Non autorisé" }, 401));
    vi.stubGlobal("fetch", fetchMock);

    await expect(del("/discussion/1")).rejects.toThrow("Non autorisé");
    expect(localStorage.getItem("token")).toBeNull();

    fetchMock.mockResolvedValue(jsonResponse([{ id: "etab-1" }]));
    const etablissements = await get<unknown[]>("/etablissement", false);
    expect(etablissements).toEqual([{ id: "etab-1" }]);
    expect(fetchMock).toHaveBeenLastCalledWith("http://localhost:3000/etablissement", {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      body: undefined,
    });
  });

  it("transmet un FormData sans Content-Type pour un envoi de fichier", async () => {
    localStorage.setItem("token", "jwt-123");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: "msg-1" }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const form = new FormData();
    form.append("contenu", "Bonjour");

    await expect(upload<{ id: string }>("/message/avec-fichier", form)).resolves.toEqual({
      id: "msg-1",
    });
    expect(fetchMock).toHaveBeenCalledWith("http://localhost:3000/message/avec-fichier", {
      method: "POST",
      headers: { Authorization: "Bearer jwt-123" },
      body: form,
    });
  });
});

describe("services/socket", () => {
  beforeEach(() => localStorage.clear());

  it("exige un token et connecte le namespace /messagerie avec le JWT", () => {
    expect(() => connectMessagerieSocket()).toThrow(/Authentification requise/);
    expect(io).not.toHaveBeenCalled();

    localStorage.setItem("token", "jwt-123");
    const socket = connectMessagerieSocket();
    expect(socket).toEqual({ id: "socket-1" });
    expect(io).toHaveBeenCalledWith("http://localhost:3000/messagerie", {
      auth: { token: "jwt-123" },
      transports: ["websocket", "polling"],
      reconnection: true,
    });
  });

  describe("telechargerFichier", () => {
    it("télécharge un blob avec jeton Bearer et extrait le nom depuis Content-Disposition", async () => {
      localStorage.setItem("token", "jwt-csv");
      const contenu = "\uFEFFmatricule;nom\r\nMAT-2026-00001;Rakoto\r\n";
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(contenu, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="eleves-6eme-a.csv"',
          },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      const res = await telechargerFichier("/eleve/export/csv?classeId=abc", "repli.csv");

      expect(fetchMock).toHaveBeenCalledWith("http://localhost:3000/eleve/export/csv?classeId=abc", {
        method: "GET",
        headers: { Authorization: "Bearer jwt-csv" },
      });
      expect(res.nomFichier).toBe("eleves-6eme-a.csv");
      const decodeSansRetraitBom = new TextDecoder("utf-8", { ignoreBOM: true });
      expect(decodeSansRetraitBom.decode(await res.blob.arrayBuffer())).toBe(contenu);
    });

    it("utilise le nom de repli lorsque Content-Disposition est absent", async () => {
      localStorage.setItem("token", "jwt-csv");
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response("a;b", {
            status: 200,
            headers: { "Content-Type": "text/csv" },
          })
        )
      );

      const res = await telechargerFichier("/eleve/export/csv", "eleves-tous.csv");
      expect(res.nomFichier).toBe("eleves-tous.csv");
    });

    it("refuse le téléchargement sans jeton et supprime le jeton sur un 401", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      await expect(telechargerFichier("/eleve/export/csv")).rejects.toThrow(
        "Authentification requise. Veuillez vous connecter."
      );
      expect(fetchMock).not.toHaveBeenCalled();

      localStorage.setItem("token", "expire");
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ message: "Jeton expiré" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })
        )
      );

      await expect(telechargerFichier("/eleve/export/csv")).rejects.toThrow("Jeton expiré");
      expect(localStorage.getItem("token")).toBeNull();
    });

    it("propage l'erreur française de l'API sur un 403 ou une panne réseau", async () => {
      localStorage.setItem("token", "jwt-prof");
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              statusCode: 403,
              message: "Vous n’avez pas les droits nécessaires pour effectuer cette action.",
              error: "Forbidden",
              timestamp: new Date().toISOString(),
              path: "/eleve/export/csv",
            }),
            { status: 403, headers: { "Content-Type": "application/json" } }
          )
        )
      );

      await expect(telechargerFichier("/eleve/export/csv")).rejects.toThrow(
        "Vous n’avez pas les droits nécessaires pour effectuer cette action."
      );

      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
      await expect(telechargerFichier("/eleve/export/csv")).rejects.toThrow(
        "Impossible de contacter le serveur"
      );
    });
  });

  describe("extraireNomFichierContentDisposition", () => {
    it("gère filename simple, filename* UTF-8 encodé et les absences", () => {
      expect(extraireNomFichierContentDisposition('attachment; filename="eleves-6eme-a.csv"')).toBe(
        "eleves-6eme-a.csv"
      );
      expect(extraireNomFichierContentDisposition("attachment; filename=eleves.csv")).toBe("eleves.csv");
      expect(
        extraireNomFichierContentDisposition(
          "attachment; filename=\"fallback.csv\"; filename*=UTF-8''eleves%20lyc%C3%A9e.csv"
        )
      ).toBe("eleves lycée.csv");
      expect(
        extraireNomFichierContentDisposition("attachment; filename*=UTF-8''%E0%A4%A.csv")
      ).not.toBeNull();
      expect(extraireNomFichierContentDisposition("inline")).toBeNull();
      expect(extraireNomFichierContentDisposition(null)).toBeNull();
    });
  });
});
