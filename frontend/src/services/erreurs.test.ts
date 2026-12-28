import { describe, expect, it } from "vitest";
import {
  LIBELLES_HTTP_FR,
  MESSAGE_RESEAU_FR,
  erreurDepuisReponseHttp,
  estErreurReseau,
  extraireMessageDepuisReponse,
  lireJsonOuNull,
  normaliserErreurAffichee,
  traduireMessageTechnique,
} from "./erreurs";
import { get, post } from "./api";

describe("services/erreurs — messages intégralement en français", () => {
  it("traduit les erreurs techniques Multer, JWT, body-parser et NestJS", () => {
    expect(traduireMessageTechnique("File too large")).toMatch(/taille maximale/);
    expect(traduireMessageTechnique("Too many files")).toMatch(/Trop de fichiers/);
    expect(traduireMessageTechnique("Unexpected field")).toMatch(/champ de fichier inattendu/);
    expect(traduireMessageTechnique("jwt expired")).toMatch(/session a expiré/i);
    expect(traduireMessageTechnique("jwt malformed")).toMatch(/jeton de session est invalide/i);
    expect(traduireMessageTechnique("Bad Request")).toBe(LIBELLES_HTTP_FR[400]);
    expect(traduireMessageTechnique("Cannot POST /inconnu")).toMatch(/n’existe pas sur le serveur/);
    expect(traduireMessageTechnique("Unexpected token < in JSON at position 0")).toMatch(/JSON sont mal formées/);
    expect(traduireMessageTechnique("Le montant doit être positif")).toBe("Le montant doit être positif");
  });

  it("reconnaît les erreurs réseau du navigateur", () => {
    expect(estErreurReseau(new TypeError("Failed to fetch"))).toBe(true);
    expect(estErreurReseau(new Error("NetworkError when attempting to fetch resource."))).toBe(true);
    expect(estErreurReseau(new Error("Identifiants invalides"))).toBe(false);
    expect(normaliserErreurAffichee(new TypeError("Failed to fetch"), "Défaut")).toBe(MESSAGE_RESEAU_FR);
    expect(normaliserErreurAffichee("boom", "Message de repli")).toBe("Message de repli");
  });

  it("joint les tableaux de messages de validation et ignore les valeurs vides", () => {
    const msg = extraireMessageDepuisReponse(
      { message: ["Erreur un", "", 42, "Erreur deux"] },
      400,
    );
    expect(msg).toBe("Erreur un • Erreur deux");
  });

  it("fournit des messages français de repli selon le code HTTP si le corps est vide ou non-JSON", async () => {
    const resHtml = {
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token < in JSON at position 0");
      },
    } as unknown as Response;

    expect(await lireJsonOuNull(resHtml)).toBeNull();
    const err = await erreurDepuisReponseHttp(resHtml);
    expect(err.message).toBe(LIBELLES_HTTP_FR[502]);
    expect(err.message).not.toMatch(/Bad Gateway/i);

    expect(extraireMessageDepuisReponse(null, 418)).toContain("418");
    expect(extraireMessageDepuisReponse({ error: "Not Found" }, 404)).toBe(LIBELLES_HTTP_FR[404]);
    expect(extraireMessageDepuisReponse({ message: "   " }, 403)).toBe(LIBELLES_HTTP_FR[403]);
  });

  it("convertit un rejet réseau de fetch en message français dans les services API", async () => {
    localStorage.setItem("token", "jwt-123");
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () => {
        throw new TypeError("Failed to fetch");
      }) as typeof fetch;

      await expect(get("/eleve")).rejects.toThrow(MESSAGE_RESEAU_FR);
      await expect(post("/classe", { nom: "6e A" })).rejects.toThrow(MESSAGE_RESEAU_FR);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("lit correctement les réponses 204 sans contenu", async () => {
    const res204 = { ok: true, status: 204, json: async () => ({}) } as unknown as Response;
    expect(await lireJsonOuNull(res204)).toBeNull();
  });

  it("ne renvoie pas le message brut anglais sur une réponse non-JSON 400", async () => {
    const res = {
      ok: false,
      status: 400,
      json: async () => {
        throw new Error("bad json");
      },
    } as unknown as Response;
    const err = await erreurDepuisReponseHttp(res);
    expect(err.message).toBe(LIBELLES_HTTP_FR[400]);
  });
});
