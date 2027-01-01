import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Pointage from "./Pointage";
import type { User } from "../../types/auth";
import {
  getMonPointage,
  pointerMonArrivee,
  pointerMonDepart,
} from "../../services/pointageService";
import type { Pointage as PointageModele } from "../../services/pointageService";

vi.mock("../../services/pointageService", () => ({
  STATUTS_POINTAGE: [
    { value: "PRESENT", label: "Présent" },
    { value: "RETARD", label: "En retard" },
    { value: "ABSENT", label: "Absent" },
  ],
  getMonPointage: vi.fn(),
  getPointages: vi.fn(),
  getPointagesParProfesseur: vi.fn(),
  getPointageParId: vi.fn(),
  pointerMonArrivee: vi.fn(),
  pointerMonDepart: vi.fn(),
  createPointage: vi.fn(),
  updatePointage: vi.fn(),
  deletePointage: vi.fn(),
  getProfesseursPointage: vi.fn(),
}));

const professeur: User = {
  id: "prof-1",
  nom: "Rakoto",
  prenom: "Jean",
  email: "jean@ecole.mg",
  role: "PROFESSEUR",
};

const directeur: User = {
  id: "dir-1",
  nom: "Ramanantsoa",
  prenom: "Paul",
  email: "dir@ecole.mg",
  role: "DIRECTEUR",
};

const aujourdhui = new Date().toISOString().slice(0, 10);

const pointageModele = (
  overrides: Partial<PointageModele> = {},
): PointageModele => ({
  id: "pt-1",
  professeurId: "prof-1",
  datePointage: "2027-01-04T00:00:00.000Z",
  heureArrivee: "1970-01-01T07:15:00.000Z",
  heureDepart: null,
  statut: "PRESENT",
  ...overrides,
});

function rendre(user: User | null) {
  return render(
    <MemoryRouter>
      <Pointage user={user} />
    </MemoryRouter>,
  );
}

describe("Pointage — vue professeur", () => {
  const getMonPointageMock = vi.mocked(getMonPointage);
  const pointerArriveeMock = vi.mocked(pointerMonArrivee);
  const pointerDepartMock = vi.mocked(pointerMonDepart);

  beforeEach(() => {
    vi.clearAllMocks();
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return { data: [], total: 0, page: 1, limit: 1, totalPages: 0 };
      }
      return { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
    });
  });

  it("affiche un pointage du jour vide, désactive le départ et propose les liens/filtres", async () => {
    rendre(professeur);

    expect(
      screen.getByRole("link", { name: "Retour au tableau de bord" }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByText("Mon pointage du jour")).toBeInTheDocument();
    expect(screen.getByText("Mon historique")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Non pointé")).toBeInTheDocument();
      expect(screen.getByText("Aucun pointage trouvé pour ces critères.")).toBeInTheDocument();
    });

    expect(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Pointer mon départ" }),
    ).toBeDisabled();

    expect(getMonPointageMock).toHaveBeenCalledWith({
      date: aujourdhui,
      page: 1,
      limit: 1,
    });
    expect(getMonPointageMock).toHaveBeenCalledWith({
      page: 1,
      limit: 10,
    });
  });

  it("affiche les heures du jour et empêche un second pointage d'arrivée", async () => {
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return {
          data: [pointageModele({ datePointage: `${aujourdhui}T00:00:00.000Z` })],
          total: 1,
          page: 1,
          limit: 1,
          totalPages: 1,
        };
      }
      return {
        data: [
          pointageModele({
            id: "pt-hist",
            datePointage: "2026-12-31T00:00:00.000Z",
            heureArrivee: "1970-01-01T07:45:00.000Z",
            heureDepart: "1970-01-01T16:30:00.000Z",
            statut: "RETARD",
          }),
        ],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      };
    });

    rendre(professeur);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Pointer mon arrivée" })).toBeDisabled();
    });
    expect(screen.getByRole("button", { name: "Pointer mon départ" })).toBeEnabled();
    expect(screen.getAllByText("07:15").length).toBeGreaterThan(0);
    expect(screen.getByText("07:45")).toBeInTheDocument();
    expect(screen.getByText("16:30")).toBeInTheDocument();
    expect(screen.getAllByText("En retard").length).toBeGreaterThan(0);
    expect(screen.getByText("31/12/2026")).toBeInTheDocument();
  });

  it("pointe l'arrivée puis le départ et rafraîchit l'historique avec un message de succès", async () => {
    const arrivee = pointageModele({
      datePointage: `${aujourdhui}T00:00:00.000Z`,
      heureArrivee: "1970-01-01T07:20:00.000Z",
    });
    const depart = pointageModele({
      ...arrivee,
      heureDepart: "1970-01-01T16:45:00.000Z",
    });
    pointerArriveeMock.mockResolvedValueOnce(arrivee);
    pointerDepartMock.mockResolvedValueOnce(depart);

    rendre(professeur);

    const btnArrivee = await screen.findByRole("button", {
      name: "Pointer mon arrivée",
    });
    await waitFor(() => expect(btnArrivee).toBeEnabled());
    await userEvent.click(btnArrivee);

    expect(pointerArriveeMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Votre arrivée a bien été enregistrée.")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Pointer mon arrivée" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Pointer mon départ" })).toBeEnabled();
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Pointer mon départ" }),
    );
    expect(pointerDepartMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Votre départ a bien été enregistré.")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Pointer mon départ" })).toBeDisabled();
    });
    expect(screen.getAllByText("16:45").length).toBeGreaterThan(0);
  });

  it("affiche le message d'erreur français du serveur quand le pointage échoue", async () => {
    pointerArriveeMock.mockRejectedValueOnce(
      new Error("Vous avez déjà enregistré votre arrivée aujourd’hui"),
    );

    rendre(professeur);
    const btnArrivee = await screen.findByRole("button", {
      name: "Pointer mon arrivée",
    });
    await waitFor(() => expect(btnArrivee).toBeEnabled());
    await userEvent.click(btnArrivee);

    expect(
      await screen.findByText("Vous avez déjà enregistré votre arrivée aujourd’hui"),
    ).toBeInTheDocument();
  });

  it("affiche l'erreur réseau de repli si l'exception n'est pas une Error", async () => {
    getMonPointageMock.mockRejectedValueOnce("panne inconnue");

    rendre(professeur);
    expect(
      await screen.findByText("Impossible de charger votre pointage du jour."),
    ).toBeInTheDocument();
  });

  it("filtre l'historique par statut et dates, pagine et réinitialise les filtres", async () => {
    rendre(professeur);

    await waitFor(() => {
      expect(getMonPointageMock).toHaveBeenCalledWith({
        page: 1,
        limit: 10,
      });
    });

    await userEvent.selectOptions(
      screen.getByLabelText("Statut"),
      "RETARD",
    );
    await waitFor(() => {
      expect(getMonPointageMock).toHaveBeenCalledWith({
        page: 1,
        limit: 10,
        statut: "RETARD",
      });
    });

    await userEvent.type(screen.getByLabelText("Date de début"), "2027-01-01");
    await userEvent.type(screen.getByLabelText("Date de fin"), "2027-01-31");
    await waitFor(() => {
      expect(getMonPointageMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          statut: "RETARD",
          dateDebut: "2027-01-01",
          dateFin: "2027-01-31",
        }),
      );
    });

    // Réinitialisation depuis l'état vide : retour aux filtres par défaut
    const boutonsReset = screen.getAllByRole("button", {
      name: "Réinitialiser les filtres",
    });
    await userEvent.click(boutonsReset[0]);
    await waitFor(() => {
      expect(getMonPointageMock).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
      });
    });
  });

  it("navigue entre les pages de l'historique quand totalPages > 1", async () => {
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return { data: [], total: 0, page: 1, limit: 1, totalPages: 0 };
      }
      const p = filtres?.page ?? 1;
      return {
        data: [
          pointageModele({
            id: `pt-page-${p}`,
            datePointage: p === 1 ? "2027-01-04T00:00:00.000Z" : "2027-01-05T00:00:00.000Z",
          }),
        ],
        total: 15,
        page: p,
        limit: 10,
        totalPages: 2,
      };
    });

    rendre(professeur);

    expect(await screen.findByText("Page 1 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Précédent" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Suivant" })).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText("Page 2 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Précédent" })).toBeEnabled();
    expect(await screen.findByText("05/01/2027")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Précédent" }));
    expect(await screen.findByText("Page 1 / 2")).toBeInTheDocument();
  });

  it("expose un lien de retour au tableau de bord pour un utilisateur non professeur", () => {
    rendre(directeur);
    expect(
      screen.getByRole("link", { name: "Retour au tableau de bord" }),
    ).toHaveAttribute("href", "/");
  });
});
