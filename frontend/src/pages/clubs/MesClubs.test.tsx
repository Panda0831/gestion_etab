import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MesClubs from "./MesClubs";
import { eleve } from "../../test/fixtures";

const getClubsEvenementByUtilisateur = vi.fn();
const get = vi.fn();
const post = vi.fn();
const del = vi.fn();

vi.mock("../../services/clubEvenementService", () => ({
  getClubsEvenementByUtilisateur: (...args: unknown[]) =>
    getClubsEvenementByUtilisateur(...args),
}));
vi.mock("../../services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  post: (...args: unknown[]) => post(...args),
  del: (...args: unknown[]) => del(...args),
}));

const clubPerso = {
  id: "club-1",
  nom: "Club Robotique",
  type: "CLUB",
  responsableId: eleve.id,
  statut: "VALIDE",
  membres: [{ id: "membre-1", role: "BUREAU", utilisateurId: eleve.id }],
};
const clubDispo = {
  id: "club-2",
  nom: "Club Théâtre",
  type: "CLUB",
  responsableId: "autre-u",
  statut: "VALIDE",
  membres: [],
};
const clubBrouillon = {
  id: "club-3",
  nom: "Club Non Validé",
  type: "CLUB",
  responsableId: "autre-u",
  statut: "EN_PREPARATION",
  membres: [],
};
const eventDispo = {
  id: "event-1",
  nom: "Journée Sport",
  type: "EVENEMENT",
  responsableId: "autre-u",
  statut: "VALIDE",
  dateDebut: "2027-06-01T08:00:00.000Z",
  dateFin: "2027-06-02T18:00:00.000Z",
  membres: [],
};
const eventPasse = {
  ...eventDispo,
  id: "event-2",
  nom: "Event Passé",
  dateFin: "2020-01-01T00:00:00.000Z",
};

const section = (name: RegExp) => {
  const heading = screen.getByRole("heading", { level: 2, name });
  return heading.closest("section") as HTMLElement;
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <MesClubs user={eleve} />
    </MemoryRouter>,
  );

describe("MesClubs (parcours adhésion aux clubs et événements)", () => {
  beforeEach(() => {
    getClubsEvenementByUtilisateur.mockImplementation((_id: string, type: string) =>
      Promise.resolve(type === "CLUB" ? [clubPerso] : []),
    );
    get.mockImplementation((endpoint: string) =>
      Promise.resolve(endpoint.includes("type=CLUB")
        ? [clubPerso, clubDispo, clubBrouillon]
        : [eventDispo, eventPasse]),
    );
    post.mockResolvedValue({});
    del.mockResolvedValue({});
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(window, "alert").mockImplementation(() => {});
  });

  it("affiche les clubs de l'utilisateur et filtre les entités disponibles", async () => {
    renderPage();

    expect(await screen.findByText("Club Robotique")).toBeInTheDocument();
    expect(within(section(/^Mes clubs/i)).getByText("Club Robotique")).toBeInTheDocument();
    expect(within(section(/Clubs à rejoindre/i)).getByText("Club Théâtre")).toBeInTheDocument();
    expect(screen.queryByText("Club Non Validé")).not.toBeInTheDocument();
    expect(within(section(/Événements à rejoindre/i)).getByText("Journée Sport")).toBeInTheDocument();
    expect(screen.queryByText("Event Passé")).not.toBeInTheDocument();
    expect(getClubsEvenementByUtilisateur).toHaveBeenCalledWith(eleve.id, "CLUB");
    expect(getClubsEvenementByUtilisateur).toHaveBeenCalledWith(eleve.id, "EVENEMENT");
  });

  it("affiche les accès Bureau/Agenda au responsable et l'empêche de quitter son club", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Club Robotique");

    const maCarte = within(section(/^Mes clubs/i)).getByText("Club Robotique").closest("article")!;
    expect(within(maCarte).getByRole("link", { name: "Espace Bureau" })).toHaveAttribute(
      "href",
      `/club/bureau/${clubPerso.id}`,
    );
    expect(within(maCarte).getByRole("link", { name: "Agenda" })).toHaveAttribute(
      "href",
      `/club/${clubPerso.id}/activites`,
    );

    await user.click(within(maCarte).getByRole("button", { name: "Quitter" }));
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining("responsable"));
    expect(del).not.toHaveBeenCalled();
  });

  it("rejoint un club disponible puis recharge les données", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Club Théâtre");

    const carte = within(section(/Clubs à rejoindre/i)).getByText("Club Théâtre").closest("article")!;
    await user.click(within(carte).getByRole("button", { name: "Rejoindre" }));

    expect(post).toHaveBeenCalledWith("/club-evenement-membre", {
      clubEvenementId: clubDispo.id,
      utilisateurId: eleve.id,
      role: "MEMBRE",
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Vous avez rejoint le club « Club Théâtre » !",
    );
    expect(getClubsEvenementByUtilisateur).toHaveBeenCalledTimes(4);
  });

  it("signale une erreur API lors de l'adhésion", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce(new Error("Adhésion refusée"));
    renderPage();
    await screen.findByText("Club Théâtre");

    await user.click(
      within(within(section(/Clubs à rejoindre/i)).getByText("Club Théâtre").closest("article")!)
        .getByRole("button", { name: "Rejoindre" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Adhésion refusée");
  });

  it("se désinscrit d'un événement après confirmation", async () => {
    const user = userEvent.setup();
    getClubsEvenementByUtilisateur.mockImplementation((_id: string, type: string) =>
      Promise.resolve(type === "EVENEMENT" ? [{
        ...eventDispo,
        responsableId: null,
        membres: [{ id: "membre-event", role: "MEMBRE", utilisateurId: eleve.id }],
      }] : []),
    );
    renderPage();
    await screen.findByText("Journée Sport");

    const maCarte = within(section(/^Mes événements/i)).getByText("Journée Sport").closest("article")!;
    await user.click(within(maCarte).getByRole("button", { name: "Se désinscrire" }));

    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Journée Sport"));
    expect(del).toHaveBeenCalledWith("/club-evenement-membre/membre-event");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Vous êtes désinscrit de « Journée Sport ».",
      ),
    );
  });

  it("ne supprime pas l'adhésion si l'utilisateur annule la confirmation", async () => {
    const user = userEvent.setup();
    vi.mocked(window.confirm).mockReturnValue(false);
    getClubsEvenementByUtilisateur.mockImplementation((_id: string, type: string) =>
      Promise.resolve(type === "CLUB" ? [{
        ...clubPerso,
        responsableId: "autre-u",
      }] : []),
    );
    renderPage();
    await screen.findByText("Club Robotique");

    await user.click(
      within(within(section(/^Mes clubs/i)).getByText("Club Robotique").closest("article")!)
        .getByRole("button", { name: "Quitter" }),
    );
    expect(del).not.toHaveBeenCalled();
  });
});
