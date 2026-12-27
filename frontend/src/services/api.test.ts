import { beforeEach, describe, expect, it, vi } from "vitest";
import { del, get, patch, post, upload } from "./api";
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
});
