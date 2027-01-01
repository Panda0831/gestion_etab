import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Pointage from "./Pointage";
import type { User } from "../../types/auth";
import {
  createPointage,
  deletePointage,
  getMonPointage,
  getPointages,
  getProfesseursPointage,
  pointerMonArrivee,
  pointerMonDepart,
  updatePointage,
} from "../../services/pointageService";
import type {
  Pointage as PointageModele,
  ProfesseurPointageResume,
} from "../../services/pointageService";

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

  it("affiche le badge Absent, le libellé brut d'un statut inconnu et des tirets pour dates/heures invalides", async () => {
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return {
          data: [
            pointageModele({
              datePointage: `${aujourdhui}T00:00:00.000Z`,
              statut: "ABSENT",
              heureArrivee: null,
            }),
          ],
          total: 1,
          page: 1,
          limit: 1,
          totalPages: 1,
        };
      }
      return {
        data: [
          pointageModele({
            id: "h-abs",
            statut: "ABSENT",
            heureArrivee: "1970-01-01Txx:yy:00.000Z",
            heureDepart: null,
            datePointage: "2027-01-05T00:00:00.000Z",
          }),
          pointageModele({
            id: "h-conge",
            statut: "CONGE" as unknown as PointageModele["statut"],
            heureArrivee: null,
            heureDepart: null,
            datePointage: "date-invalide",
          }),
          pointageModele({
            id: "h-vide",
            statut: "PRESENT",
            heureArrivee: "",
            heureDepart: "",
            datePointage: "",
          }),
        ],
        total: 3,
        page: 1,
        limit: 10,
        totalPages: 1,
      };
    });

    rendre(professeur);

    await waitFor(() => {
      expect(screen.getAllByText("Absent").length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.getByText("CONGE")).toHaveClass("ptg-badge-neutre");
    expect(screen.getByText("05/01/2027")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(8);
    expect(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Pointer mon départ" }),
    ).toBeDisabled();
  });

  it("ramène la pagination à la dernière page disponible quand l'historique rétrécit après une action", async () => {
    let totalPagesCourant = 2;
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return {
          data: [
            pointageModele({
              datePointage: `${aujourdhui}T00:00:00.000Z`,
            }),
          ],
          total: 1,
          page: 1,
          limit: 1,
          totalPages: 1,
        };
      }
      const p = filtres?.page ?? 1;
      return {
        data: [pointageModele({ id: `pt-p${p}` })],
        total: totalPagesCourant * 10,
        page: p,
        limit: 10,
        totalPages: totalPagesCourant,
      };
    });
    pointerDepartMock.mockResolvedValueOnce(
      pointageModele({
        datePointage: `${aujourdhui}T00:00:00.000Z`,
        heureDepart: "1970-01-01T16:00:00.000Z",
      }),
    );

    rendre(professeur);

    expect(await screen.findByText("Page 1 / 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText("Page 2 / 2")).toBeInTheDocument();

    totalPagesCourant = 1;
    const btnDepart = screen.getByRole("button", { name: "Pointer mon départ" });
    await waitFor(() => expect(btnDepart).toBeEnabled());
    await userEvent.click(btnDepart);

    expect(
      await screen.findByText("Votre départ a bien été enregistré."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(getMonPointageMock).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
      });
    });
    expect(await screen.findByText("Page 1 / 1")).toBeInTheDocument();
  });

  it("affiche le repli français quand l'historique échoue avec un message vide ou non Error", async () => {
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return { data: [], total: 0, page: 1, limit: 1, totalPages: 0 };
      }
      return Promise.reject(new Error(""));
    });

    const premier = rendre(professeur);
    expect(
      await screen.findByText("Impossible de charger votre historique."),
    ).toBeInTheDocument();
    premier.unmount();

    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return { data: [], total: 0, page: 1, limit: 1, totalPages: 0 };
      }
      return Promise.reject("coupure");
    });

    rendre(professeur);
    expect(
      await screen.findByText("Impossible de charger votre historique."),
    ).toBeInTheDocument();
  });

  it("affiche l'erreur serveur puis le repli français quand le pointage du départ échoue", async () => {
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return {
          data: [
            pointageModele({
              datePointage: `${aujourdhui}T00:00:00.000Z`,
            }),
          ],
          total: 1,
          page: 1,
          limit: 1,
          totalPages: 1,
        };
      }
      return { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
    });
    pointerDepartMock
      .mockRejectedValueOnce(new Error("Départ déjà enregistré côté serveur"))
      .mockRejectedValueOnce("panne reseau");

    rendre(professeur);

    const btnDepart = await screen.findByRole("button", {
      name: "Pointer mon départ",
    });
    await waitFor(() => expect(btnDepart).toBeEnabled());

    await userEvent.click(btnDepart);
    expect(
      await screen.findByText("Départ déjà enregistré côté serveur"),
    ).toBeInTheDocument();

    await userEvent.click(btnDepart);
    expect(
      await screen.findByText("Impossible d’enregistrer votre départ."),
    ).toBeInTheDocument();
  });

  it("réinitialise les filtres depuis le bouton de l'état vide de l'historique professeur", async () => {
    getMonPointageMock.mockImplementation(async (filtres) => {
      if (filtres?.date) {
        return { data: [], total: 0, page: 1, limit: 1, totalPages: 0 };
      }
      if (filtres?.statut) {
        return { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
      }
      return {
        data: [pointageModele({ datePointage: "2027-01-05T00:00:00.000Z" })],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      };
    });

    rendre(professeur);
    expect(await screen.findByText("05/01/2027")).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Statut"), "RETARD");
    expect(
      await screen.findByText("Aucun pointage trouvé pour ces critères."),
    ).toBeInTheDocument();

    const conteneurVide = screen
      .getByText("Aucun pointage trouvé pour ces critères.")
      .closest(".dash-empty") as HTMLElement;
    await userEvent.click(
      within(conteneurVide).getByRole("button", {
        name: "Réinitialiser les filtres",
      }),
    );

    expect(await screen.findByText("05/01/2027")).toBeInTheDocument();
    await waitFor(() => {
      expect(getMonPointageMock).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
      });
    });
  });
});

const professeursFixture: ProfesseurPointageResume[] = [
  {
    id: "prof-1",
    nom: "Rakoto",
    prenom: "Jean",
    email: "jean@ecole.mg",
    role: "PROFESSEUR",
    actif: true,
  },
  {
    id: "prof-2",
    nom: "Rabe",
    prenom: "Marie",
    email: "marie@ecole.mg",
    role: "PROFESSEUR",
    actif: true,
  },
];

function reponsePage(data: PointageModele[], totalPages = 1, page = 1, total?: number) {
  return {
    data,
    total: total ?? data.length,
    page,
    limit: 10,
    totalPages,
  };
}

describe("Pointage — vue gestion (directeur et secrétaire)", () => {
  const getPointagesMock = vi.mocked(getPointages);
  const getProfesseursMock = vi.mocked(getProfesseursPointage);
  const createMock = vi.mocked(createPointage);
  const updateMock = vi.mocked(updatePointage);
  const deleteMock = vi.mocked(deletePointage);

  const pointageAvecProf = (overrides: Partial<PointageModele> = {}) =>
    pointageModele({
      id: "pt-1",
      professeurId: "prof-1",
      professeur: professeursFixture[0],
      ...overrides,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    getProfesseursMock.mockResolvedValue(professeursFixture);
    getPointagesMock.mockResolvedValue(reponsePage([pointageAvecProf()]));
    createMock.mockResolvedValue(pointageAvecProf({ id: "pt-new" }));
    updateMock.mockResolvedValue(pointageAvecProf());
    deleteMock.mockResolvedValue(pointageAvecProf());
  });

  it("charge les professeurs et l'historique global pour le directeur", async () => {
    rendre(directeur);

    expect(
      screen.getByText("Enregistrer un pointage manuel"),
    ).toBeInTheDocument();
    expect(screen.getByText("Historique des pointages")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Retour au tableau de bord" }),
    ).toHaveAttribute("href", "/");

    const ligne = await screen.findByRole("row", { name: /Jean Rakoto/ });
    expect(within(ligne).getByText("Jean Rakoto")).toBeInTheDocument();
    expect(within(ligne).getByText("04/01/2027")).toBeInTheDocument();
    expect(within(ligne).getByText("07:15")).toBeInTheDocument();
    expect(within(ligne).getByText("jean@ecole.mg")).toBeInTheDocument();

    expect(getProfesseursMock).toHaveBeenCalledTimes(1);
    expect(getPointagesMock).toHaveBeenCalledWith({ page: 1, limit: 10 });

    // Le sélecteur de création contient les professeurs chargés
    const selectProf = screen.getByLabelText("Professeur") as HTMLSelectElement;
    await waitFor(() => expect(selectProf.options).toHaveLength(3));
    expect(screen.getByLabelText("Date du pointage")).toHaveValue(aujourdhui);

    // Le directeur voit le bouton Supprimer
    expect(screen.getByRole("button", { name: "Supprimer" })).toBeInTheDocument();
  });

  it("permet au secrétaire de créer et modifier mais masque la suppression", async () => {
    const secretaire: User = { ...directeur, id: "sec-1", role: "SECRETAIRE" };
    rendre(secretaire);

    expect(
      await screen.findByRole("button", { name: "Modifier" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Professeur")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Supprimer" }),
    ).not.toBeInTheDocument();
  });

  it("valide le professeur obligatoire et l'intervalle horaire avant de créer", async () => {
    rendre(directeur);
    await screen.findByRole("button", { name: "Créer le pointage" });

    // 1. Sans professeur
    await userEvent.click(
      screen.getByRole("button", { name: "Créer le pointage" }),
    );
    expect(
      await screen.findByText("Veuillez sélectionner un professeur."),
    ).toBeInTheDocument();
    expect(createMock).not.toHaveBeenCalled();

    // 2. Date obligatoire
    await userEvent.selectOptions(screen.getByLabelText("Professeur"), "prof-1");
    fireEvent.change(screen.getByLabelText("Date du pointage"), {
      target: { value: "" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Créer le pointage" }),
    );
    expect(
      await screen.findByText("Veuillez choisir la date du pointage."),
    ).toBeInTheDocument();
    expect(createMock).not.toHaveBeenCalled();

    // 3. Départ avant arrivée
    fireEvent.change(screen.getByLabelText("Date du pointage"), {
      target: { value: aujourdhui },
    });
    fireEvent.change(screen.getByLabelText("Heure d’arrivée"), {
      target: { value: "09:00" },
    });
    fireEvent.change(screen.getByLabelText("Heure de départ"), {
      target: { value: "08:30" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Créer le pointage" }),
    );
    expect(
      await screen.findByText(
        "L’heure de départ doit être postérieure ou égale à l’heure d’arrivée",
      ),
    ).toBeInTheDocument();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("crée un pointage manuel avec statut automatique (chaîne vide) et recharge la liste", async () => {
    rendre(directeur);

    await userEvent.selectOptions(
      await screen.findByLabelText("Professeur"),
      "prof-1",
    );
    fireEvent.change(screen.getByLabelText("Heure d’arrivée"), {
      target: { value: "07:10" },
    });

    const appelsAvant = getPointagesMock.mock.calls.length;
    await userEvent.click(
      screen.getByRole("button", { name: "Créer le pointage" }),
    );

    expect(createMock).toHaveBeenCalledWith({
      professeurId: "prof-1",
      datePointage: aujourdhui,
      heureArrivee: "07:10",
      heureDepart: undefined,
      statut: "",
    });
    expect(await screen.findByText("Pointage créé avec succès.")).toBeInTheDocument();
    await waitFor(() => {
      expect(getPointagesMock.mock.calls.length).toBeGreaterThan(appelsAvant);
    });
    // Le sélecteur professeur est réinitialisé après succès
    expect((screen.getByLabelText("Professeur") as HTMLSelectElement).value).toBe("");
  });

  it("transmet un statut explicite à la création et affiche l'erreur métier du serveur", async () => {
    createMock.mockRejectedValueOnce(
      new Error("Ce professeur possède déjà un pointage pour cette date"),
    );
    rendre(directeur);

    await userEvent.selectOptions(
      await screen.findByLabelText("Professeur"),
      "prof-2",
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Statut du pointage"),
      "ABSENT",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Créer le pointage" }),
    );

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ professeurId: "prof-2", statut: "ABSENT" }),
    );
    expect(
      await screen.findByText("Ce professeur possède déjà un pointage pour cette date"),
    ).toBeInTheDocument();
  });

  it("filtre l'historique gestion par professeur, statut et période et pagine", async () => {
    getPointagesMock.mockImplementation(async (filtres) => {
      const p = filtres?.page ?? 1;
      return reponsePage([pointageAvecProf()], 3, p, 25);
    });
    rendre(directeur);

    await screen.findByText("Page 1 / 3");

    await userEvent.selectOptions(
      screen.getByLabelText("Filtrer par professeur"),
      "prof-2",
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Filtrer par statut"),
      "ABSENT",
    );
    fireEvent.change(screen.getByLabelText("Date de début"), {
      target: { value: "2027-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Date de fin"), {
      target: { value: "2027-01-31" },
    });

    await waitFor(() => {
      expect(getPointagesMock).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
        professeurId: "prof-2",
        statut: "ABSENT",
        dateDebut: "2027-01-01",
        dateFin: "2027-01-31",
      });
    });

    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText("Page 2 / 3")).toBeInTheDocument();
    await waitFor(() => {
      expect(getPointagesMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, professeurId: "prof-2" }),
      );
    });

    await userEvent.click(
      screen.getAllByRole("button", { name: "Réinitialiser les filtres" })[0],
    );
    await waitFor(() => {
      expect(getPointagesMock).toHaveBeenLastCalledWith({
        page: 1,
        limit: 10,
      });
    });
  });

  it("modifie un pointage en ligne en envoyant null pour effacer une heure", async () => {
    rendre(directeur);

    await userEvent.click(
      await screen.findByRole("button", { name: "Modifier" }),
    );

    const arriveeInput = screen.getByLabelText("Heure d’arrivée à modifier");
    const departInput = screen.getByLabelText("Heure de départ à modifier");
    // Valeur initiale lue directement sur la chaîne UTC (pas de décalage de fuseau)
    expect(arriveeInput).toHaveValue("07:15");
    expect(departInput).toHaveValue("");

    fireEvent.change(arriveeInput, { target: { value: "" } });
    fireEvent.change(departInput, { target: { value: "17:05" } });
    await userEvent.selectOptions(
      screen.getByLabelText("Statut à modifier"),
      "ABSENT",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer" }),
    );

    expect(updateMock).toHaveBeenCalledWith("pt-1", {
      heureArrivee: null,
      heureDepart: "17:05",
      statut: "ABSENT",
    });
    expect(
      await screen.findByText("Pointage mis à jour avec succès."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByLabelText("Heure d’arrivée à modifier"),
      ).not.toBeInTheDocument();
    });
  });

  it("annule l'édition sans appeler l'API et bloque un intervalle incohérent", async () => {
    rendre(directeur);

    await userEvent.click(
      await screen.findByRole("button", { name: "Modifier" }),
    );
    fireEvent.change(screen.getByLabelText("Heure d’arrivée à modifier"), {
      target: { value: "10:00" },
    });
    fireEvent.change(screen.getByLabelText("Heure de départ à modifier"), {
      target: { value: "09:00" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(
      await screen.findByText(
        "L’heure de départ doit être postérieure ou égale à l’heure d’arrivée",
      ),
    ).toBeInTheDocument();
    expect(updateMock).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(
      screen.queryByLabelText("Heure d’arrivée à modifier"),
    ).not.toBeInTheDocument();
  });

  it("affiche l'erreur serveur lorsque la modification échoue", async () => {
    updateMock.mockRejectedValueOnce(
      new Error("Ce professeur possède déjà un pointage pour cette date"),
    );
    rendre(directeur);

    await userEvent.click(
      await screen.findByRole("button", { name: "Modifier" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(
      await screen.findByText("Ce professeur possède déjà un pointage pour cette date"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Heure d’arrivée à modifier"),
    ).toBeInTheDocument();
  });

  it("supprime en deux clics (confirmation puis Confirmer) pour le directeur", async () => {
    rendre(directeur);

    const ligne = await screen.findByRole("row", { name: /Jean Rakoto/ });
    await userEvent.click(
      within(ligne).getByRole("button", { name: "Supprimer" }),
    );

    // 1er clic : aucune suppression effective
    expect(deleteMock).not.toHaveBeenCalled();
    expect(within(ligne).getByText("Confirmer ?")).toBeInTheDocument();

    // Annulation de la confirmation
    await userEvent.click(
      within(ligne).getByRole("button", { name: "Annuler" }),
    );
    expect(deleteMock).not.toHaveBeenCalled();
    expect(within(ligne).queryByText("Confirmer ?")).not.toBeInTheDocument();

    // Confirmation effective au 2e clic
    await userEvent.click(
      within(ligne).getByRole("button", { name: "Supprimer" }),
    );
    await userEvent.click(
      within(ligne).getByRole("button", { name: "Confirmer" }),
    );

    expect(deleteMock).toHaveBeenCalledWith("pt-1");
    expect(
      await screen.findByText("Pointage supprimé avec succès."),
    ).toBeInTheDocument();
  });

  it("affiche l'erreur serveur quand la suppression échoue", async () => {
    deleteMock.mockRejectedValueOnce(new Error("Pointage introuvable"));
    rendre(directeur);

    const ligne = await screen.findByRole("row", { name: /Jean Rakoto/ });
    await userEvent.click(
      within(ligne).getByRole("button", { name: "Supprimer" }),
    );
    await userEvent.click(
      within(ligne).getByRole("button", { name: "Confirmer" }),
    );

    expect(await screen.findByText("Pointage introuvable")).toBeInTheDocument();
  });

  it("affiche l'état vide et permet de réinitialiser les filtres de gestion", async () => {
    getPointagesMock.mockResolvedValue(reponsePage([]));
    rendre(directeur);

    expect(
      await screen.findByText("Aucun pointage trouvé pour ces critères."),
    ).toBeInTheDocument();

    await userEvent.selectOptions(
      screen.getByLabelText("Filtrer par professeur"),
      "prof-1",
    );
    expect(
      screen.getAllByRole("button", { name: "Réinitialiser les filtres" }).length,
    ).toBeGreaterThan(0);

    // Le bouton présent dans l'état vide réinitialise également les filtres
    const ligneEtatVide = screen
      .getByText("Aucun pointage trouvé pour ces critères.")
      .parentElement as HTMLElement;
    await userEvent.click(
      within(ligneEtatVide).getByRole("button", {
        name: "Réinitialiser les filtres",
      }),
    );
    await waitFor(() => {
      expect(getPointagesMock).toHaveBeenLastCalledWith({ page: 1, limit: 10 });
    });
  });

  it("affiche l'erreur serveur quand la liste des professeurs ne charge pas", async () => {
    getProfesseursMock.mockRejectedValueOnce(new Error("Service indisponible"));
    rendre(directeur);

    expect(await screen.findByText("Service indisponible")).toBeInTheDocument();
  });

  it("affiche l'erreur de chargement de l'historique en cas d'échec API", async () => {
    getPointagesMock.mockRejectedValueOnce(new Error("Erreur base de données"));
    rendre(directeur);

    expect(
      await screen.findByText("Erreur base de données"),
    ).toBeInTheDocument();
  });

  it("refuse l'affichage aux rôles non autorisés (COMPTABLE, ELEVE, null)", () => {
    const comptable: User = { ...directeur, role: "COMPTABLE" };
    const { unmount } = render(
      <MemoryRouter>
        <Pointage user={comptable} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Vous n’avez pas accès au pointage des professeurs."),
    ).toBeInTheDocument();
    unmount();

    const { unmount: unmountEleve } = render(
      <MemoryRouter>
        <Pointage user={{ ...directeur, role: "ELEVE" }} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Vous n’avez pas accès au pointage des professeurs."),
    ).toBeInTheDocument();
    unmountEleve();

    rendre(null);
    expect(
      screen.getByText("Vous n’avez pas accès au pointage des professeurs."),
    ).toBeInTheDocument();
    expect(getPointagesMock).not.toHaveBeenCalled();
    expect(getMonPointage).not.toHaveBeenCalled();
  });

  it("affiche professeurId quand la relation professeur est absente et « — » pour dates/heures invalides", async () => {
    getPointagesMock.mockResolvedValueOnce(
      reponsePage([
        pointageAvecProf({
          id: "pt-sans-rel",
          professeur: undefined,
          professeurId: "prof-sans-nom",
          datePointage: "invalide",
          heureArrivee: null,
          heureDepart: "1970-01-01Txx:yy:00.000Z",
        }),
      ]),
    );
    rendre(directeur);

    const ligne = await screen.findByRole("row", { name: /prof-sans-nom/ });
    expect(within(ligne).getByText("prof-sans-nom")).toBeInTheDocument();
    expect(within(ligne).getAllByText("—")).toHaveLength(3);

    await userEvent.click(
      within(ligne).getByRole("button", { name: "Modifier" }),
    );
    expect(screen.getByLabelText("Heure d’arrivée à modifier")).toHaveValue("");
    expect(screen.getByLabelText("Heure de départ à modifier")).toHaveValue("");
  });

  it("affiche les messages de repli quand chargement, création, modification et suppression échouent sans Error", async () => {
    getProfesseursMock.mockRejectedValueOnce("x");
    const chargementProfesseurs = rendre(directeur);
    expect(
      await screen.findByText("Impossible de charger la liste des professeurs."),
    ).toBeInTheDocument();
    chargementProfesseurs.unmount();

    getPointagesMock.mockRejectedValueOnce("x");
    const chargementHistorique = rendre(directeur);
    expect(
      await screen.findByText("Impossible de charger les pointages."),
    ).toBeInTheDocument();
    chargementHistorique.unmount();

    createMock.mockRejectedValueOnce("x");
    updateMock.mockRejectedValueOnce("x");
    deleteMock.mockRejectedValueOnce("x");
    rendre(directeur);
    await screen.findByRole("row", { name: /Jean Rakoto/ });

    await userEvent.selectOptions(screen.getByLabelText("Professeur"), "prof-1");
    await userEvent.click(
      screen.getByRole("button", { name: "Créer le pointage" }),
    );
    expect(
      await screen.findByText("Impossible de créer le pointage."),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Modifier" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(
      await screen.findByText("Impossible de modifier le pointage."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));

    await userEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(
      await screen.findByText("Impossible de supprimer le pointage."),
    ).toBeInTheDocument();
  });

  it("ignore la résolution ou le rejet tardif de getProfesseursPointage après démontage", async () => {
    let resoudre!: (v: ProfesseurPointageResume[]) => void;
    const promesse1 = new Promise<ProfesseurPointageResume[]>((res) => {
      resoudre = res;
    });
    getProfesseursMock.mockReturnValueOnce(promesse1);

    const premier = rendre(directeur);
    premier.unmount();
    await act(async () => {
      resoudre(professeursFixture);
      await Promise.resolve();
    });
    expect(getProfesseursMock).toHaveBeenCalledTimes(1);

    let rejeter!: (e: unknown) => void;
    const promesse2 = new Promise<ProfesseurPointageResume[]>((_, rej) => {
      rejeter = rej;
    });
    getProfesseursMock.mockReturnValueOnce(promesse2);
    const second = rendre(directeur);
    second.unmount();
    await act(async () => {
      rejeter(new Error("tardif"));
      await Promise.resolve();
    });
  });
});
