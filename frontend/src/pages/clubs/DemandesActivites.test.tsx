import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DemandesActivites from "./DemandesActivites";

const get = vi.fn();
const post = vi.fn();
const patch = vi.fn();
const del = vi.fn();

vi.mock("../../services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  post: (...args: unknown[]) => post(...args),
  patch: (...args: unknown[]) => patch(...args),
  del: (...args: unknown[]) => del(...args),
}));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useParams: vi.fn(() => ({ id: "club-1" })) };
});

const activites = [
  {
    id: "act-2",
    titre: "Sortie au musée",
    description: "Visite guidée",
    dateActivite: "2027-05-20T14:00:00.000Z",
    lieu: "Musée",
  },
  {
    id: "act-1",
    titre: "Réunion d'accueil",
    dateActivite: "2027-01-10T10:00:00.000Z",
    lieu: "Salle A1",
  },
];

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/club/club-1/activites"]}>
      <Routes>
        <Route path="/club/:id/activites" element={<DemandesActivites />} />
      </Routes>
    </MemoryRouter>,
  );

describe("DemandesActivites (agenda du club)", () => {
  beforeEach(() => {
    vi.mocked(useParams).mockReturnValue({ id: "club-1" });
    get.mockResolvedValue(activites);
    post.mockResolvedValue({});
    patch.mockResolvedValue({});
    del.mockResolvedValue({});
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("charge les activités du club et les affiche dans l'ordre chronologique", async () => {
    renderPage();

    expect(await screen.findByText("Réunion d'accueil")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/activite?clubEvenementId=club-1");
    const titres = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titres).toEqual(["Réunion d'accueil", "Sortie au musée"]);
    expect(screen.getByText("2 activités programmées")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Retour à l'Espace Bureau/i })).toHaveAttribute(
      "href",
      "/club/bureau/club-1",
    );
  });

  it("affiche un état vide et une erreur de chargement", async () => {
    get.mockResolvedValueOnce([]);
    renderPage();
    expect(await screen.findByText(/Aucune activité pour ce club/i)).toBeInTheDocument();

    get.mockRejectedValueOnce(new Error("Club introuvable"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Club introuvable");
  });

  it("crée une activité et recharge l'agenda", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Réunion d'accueil");

    await user.click(screen.getByRole("button", { name: /\+ Créer une activité/i }));
    await user.type(screen.getByLabelText(/Titre \*/i), "Atelier robotique");
    await user.type(screen.getByLabelText(/Description/i), "Construction d'un robot");
    await user.type(screen.getByLabelText(/Date et heure \*/i), "2027-03-15T14:30");
    await user.type(screen.getByLabelText(/Lieu/i), "Salle B12");
    await user.click(screen.getByRole("button", { name: "Créer l'activité" }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith("/activite", {
      clubEvenementId: "club-1",
      titre: "Atelier robotique",
      description: "Construction d'un robot",
      dateActivite: new Date("2027-03-15T14:30").toISOString(),
      lieu: "Salle B12",
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Activité programmée.");
  });

  it("pré-remplit le formulaire et modifie une activité existante", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Sortie au musée");

    const carte = screen.getByRole("heading", { name: "Sortie au musée" }).closest("li")!;
    await user.click(within(carte).getByRole("button", { name: "Modifier" }));

    expect(screen.getByRole("heading", { name: "Modifier l'activité" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Titre \*/i)).toHaveValue("Sortie au musée");
    await user.clear(screen.getByLabelText(/Titre \*/i));
    await user.type(screen.getByLabelText(/Titre \*/i), "Sortie au parc");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => expect(patch).toHaveBeenCalledWith(
      "/activite/act-2",
      expect.objectContaining({ titre: "Sortie au parc" }),
    ));
    expect(await screen.findByRole("status")).toHaveTextContent("Activité mise à jour.");
  });

  it("supprime une activité après confirmation", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Réunion d'accueil");

    const carte = screen.getByRole("heading", { name: "Réunion d'accueil" }).closest("li")!;
    await user.click(within(carte).getByRole("button", { name: "Supprimer" }));

    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining("Supprimer l'activité « Réunion d'accueil » ?"),
    );
    expect(del).toHaveBeenCalledWith("/activite/act-1");
    expect(await screen.findByRole("status")).toHaveTextContent("Activité supprimée.");
  });

  it("n'appelle pas l'API si la confirmation de suppression est refusée", async () => {
    const user = userEvent.setup();
    vi.mocked(window.confirm).mockReturnValue(false);
    renderPage();
    await screen.findByText("Réunion d'accueil");

    await user.click(
      within(screen.getByRole("heading", { name: "Réunion d'accueil" }).closest("li")!)
        .getByRole("button", { name: "Supprimer" }),
    );
    expect(del).not.toHaveBeenCalled();
  });
});
