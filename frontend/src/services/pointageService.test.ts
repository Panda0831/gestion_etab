import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
}));

import { del, get, patch, post } from "./api";
import {
  STATUTS_POINTAGE,
  construireQueryPointage,
  createPointage,
  deletePointage,
  getMonPointage,
  getPointageParId,
  getPointages,
  getPointagesParProfesseur,
  getProfesseursPointage,
  nettoyerCreationPointage,
  nettoyerModificationPointage,
  pointerMonArrivee,
  pointerMonDepart,
  updatePointage,
} from "./pointageService";

describe("services/pointageService", () => {
  beforeEach(() => {
    vi.mocked(get).mockReset().mockResolvedValue({ data: [], total: 0, page: 1, limit: 20, totalPages: 0 });
    vi.mocked(post).mockReset().mockResolvedValue({ id: "p-1" });
    vi.mocked(patch).mockReset().mockResolvedValue({ id: "p-1" });
    vi.mocked(del).mockReset().mockResolvedValue({ id: "p-1" });
  });

  describe("construireQueryPointage", () => {
    it("renvoie une chaîne vide sans aucun filtre", () => {
      expect(construireQueryPointage()).toBe("");
      expect(construireQueryPointage({})).toBe("");
    });

    it("sérialise tous les filtres renseignés et encode les valeurs", () => {
      const query = construireQueryPointage({
        date: "2027-01-04",
        dateDebut: "2027-01-01",
        dateFin: "2027-01-31",
        professeurId: "prof uuid/1",
        statut: "RETARD",
        page: 3,
        limit: 10,
      });
      const params = new URLSearchParams(query.slice(1));
      expect(query.startsWith("?")).toBe(true);
      expect(params.get("date")).toBe("2027-01-04");
      expect(params.get("dateDebut")).toBe("2027-01-01");
      expect(params.get("dateFin")).toBe("2027-01-31");
      expect(params.get("professeurId")).toBe("prof uuid/1");
      expect(params.get("statut")).toBe("RETARD");
      expect(params.get("page")).toBe("3");
      expect(params.get("limit")).toBe("10");
    });

    it("ignore les chaînes vides et les numéros de page/limite invalides ou nuls", () => {
      expect(
        construireQueryPointage({
          date: "",
          dateDebut: "",
          dateFin: "",
          professeurId: "",
          statut: "",
          page: 0,
          limit: 0,
        }),
      ).toBe("");
      expect(construireQueryPointage({ page: Number.NaN, limit: Number.NaN })).toBe("");
      expect(construireQueryPointage({ page: -2, limit: -5 })).toBe("");
      expect(construireQueryPointage({ page: 2, limit: 50 })).toBe("?page=2&limit=50");
    });
  });

  describe("nettoyage des payloads", () => {
    it("nettoyerCreationPointage omet heureArrivee, heureDepart et statut vides", () => {
      expect(
        nettoyerCreationPointage({
          professeurId: "prof-1",
          datePointage: "2027-01-04",
          heureArrivee: "",
          heureDepart: "",
          statut: "",
        }),
      ).toEqual({ professeurId: "prof-1", datePointage: "2027-01-04" });

      expect(
        nettoyerCreationPointage({
          professeurId: "prof-1",
          datePointage: "2027-01-04",
          heureArrivee: "07:15",
          heureDepart: "16:30",
          statut: "RETARD",
        }),
      ).toEqual({
        professeurId: "prof-1",
        datePointage: "2027-01-04",
        heureArrivee: "07:15",
        heureDepart: "16:30",
        statut: "RETARD",
      });
    });

    it("nettoyerModificationPointage conserve null pour effacer, omet undefined et chaînes vides", () => {
      expect(
        nettoyerModificationPointage({
          heureDepart: "",
          heureArrivee: undefined,
          datePointage: "",
          statut: "",
        }),
      ).toEqual({});

      expect(
        nettoyerModificationPointage({
          heureDepart: null,
          heureArrivee: "08:00",
          statut: "PRESENT",
        }),
      ).toEqual({ heureDepart: null, heureArrivee: "08:00", statut: "PRESENT" });

      expect(nettoyerModificationPointage({ heureArrivee: null })).toEqual({
        heureArrivee: null,
      });
      expect(nettoyerModificationPointage({ datePointage: "2027-01-05" })).toEqual({
        datePointage: "2027-01-05",
      });
      expect(
        nettoyerModificationPointage({
          datePointage: "2027-01-06",
          heureArrivee: "07:30",
          heureDepart: "17:30",
          statut: "RETARD",
        }),
      ).toEqual({
        datePointage: "2027-01-06",
        heureArrivee: "07:30",
        heureDepart: "17:30",
        statut: "RETARD",
      });
    });
  });

  describe("appels API", () => {
    it("pointerMonArrivee appelle POST /pointage/moi/arrivee avec un corps vide", async () => {
      await pointerMonArrivee();
      expect(post).toHaveBeenCalledWith("/pointage/moi/arrivee", {});
    });

    it("pointerMonDepart appelle POST /pointage/moi/depart avec un corps vide", async () => {
      await pointerMonDepart();
      expect(post).toHaveBeenCalledWith("/pointage/moi/depart", {});
    });

    it("getMonPointage appelle GET /pointage/moi avec les filtres", async () => {
      await getMonPointage({ page: 2, limit: 5, statut: "PRESENT" });
      expect(get).toHaveBeenCalledWith("/pointage/moi?statut=PRESENT&page=2&limit=5");

      await getMonPointage();
      expect(get).toHaveBeenLastCalledWith("/pointage/moi");
    });

    it("getPointages appelle GET /pointage avec les filtres de période et professeur", async () => {
      await getPointages({ dateDebut: "2027-01-01", dateFin: "2027-01-31", professeurId: "pr-9" });
      expect(get).toHaveBeenCalledWith(
        "/pointage?dateDebut=2027-01-01&dateFin=2027-01-31&professeurId=pr-9",
      );

      await getPointages();
      expect(get).toHaveBeenLastCalledWith("/pointage");
    });

    it("getPointagesParProfesseur encode l’identifiant dans le chemin et ajoute les filtres", async () => {
      await getPointagesParProfesseur("prof/id 1", { date: "2027-01-04", page: 1 });
      expect(get).toHaveBeenCalledWith(
        "/pointage/professeur/prof%2Fid%201?date=2027-01-04&page=1",
      );
    });

    it("getPointageParId appelle GET /pointage/:id encodé", async () => {
      await getPointageParId("id-pointage");
      expect(get).toHaveBeenCalledWith("/pointage/id-pointage");
    });

    it("createPointage envoie un POST nettoyé sur /pointage", async () => {
      await createPointage({
        professeurId: "pr-1",
        datePointage: "2027-01-04",
        heureArrivee: "07:20",
        heureDepart: "",
        statut: "",
      });
      expect(post).toHaveBeenCalledWith("/pointage", {
        professeurId: "pr-1",
        datePointage: "2027-01-04",
        heureArrivee: "07:20",
      });
    });

    it("updatePointage envoie un PATCH nettoyé sur /pointage/:id", async () => {
      await updatePointage("pt/2", { statut: "ABSENT", heureDepart: "" });
      expect(patch).toHaveBeenCalledWith("/pointage/pt%2F2", { statut: "ABSENT" });
    });

    it("deletePointage appelle del sur /pointage/:id encodé", async () => {
      await deletePointage("pt/3");
      expect(del).toHaveBeenCalledWith("/pointage/pt%2F3");
    });

    it("getProfesseursPointage interroge GET /utilisateur avec role=PROFESSEUR", async () => {
      await getProfesseursPointage();
      expect(get).toHaveBeenCalledWith("/utilisateur?role=PROFESSEUR");
    });
  });

  it("expose les trois statuts de pointage avec leurs libellés français", () => {
    expect(STATUTS_POINTAGE.map((s) => s.value)).toEqual([
      "PRESENT",
      "RETARD",
      "ABSENT",
    ]);
    expect(STATUTS_POINTAGE.map((s) => s.label)).toEqual([
      "Présent",
      "En retard",
      "Absent",
    ]);
  });
});
