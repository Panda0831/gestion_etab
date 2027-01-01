import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnimatedRoutes } from "../../App";
import Navbar from "../../components/NavBar";
import type { Role, User } from "../../types/auth";

vi.mock("../../services/communicationService", () => ({
  getCommunications: vi.fn().mockResolvedValue([]),
}));

vi.mock("../../services/pointageService", () => ({
  STATUTS_POINTAGE: [
    { value: "PRESENT", label: "Présent" },
    { value: "RETARD", label: "En retard" },
    { value: "ABSENT", label: "Absent" },
  ],
  getMonPointage: vi
    .fn()
    .mockResolvedValue({ data: [], total: 0, page: 1, limit: 10, totalPages: 0 }),
  getPointages: vi
    .fn()
    .mockResolvedValue({ data: [], total: 0, page: 1, limit: 10, totalPages: 0 }),
  getProfesseursPointage: vi.fn().mockResolvedValue([]),
  pointerMonArrivee: vi.fn(),
  pointerMonDepart: vi.fn(),
  createPointage: vi.fn(),
  updatePointage: vi.fn(),
  deletePointage: vi.fn(),
}));

// Pages lourdes remplacées par des repères légers pour tester uniquement le routage.
vi.mock("../Home", () => ({
  default: () => <div>Repère page d’accueil</div>,
}));

vi.mock("../director/DirectorDashboard", () => ({
  default: () => <div>Repère tableau de bord directeur</div>,
}));

vi.mock("../../components/Login", () => ({
  default: () => <div>Repère page de connexion</div>,
}));

const fabriquerUser = (role: Role): User => ({
  id: `u-${role.toLowerCase()}`,
  nom: "Test",
  prenom: "Utilisateur",
  email: `${role.toLowerCase()}@ecole.mg`,
  role,
});

function rendreRoutePointage(user: User | null) {
  return render(
    <MemoryRouter initialEntries={["/pointage"]}>
      <AnimatedRoutes
        user={user}
        onLoginSuccess={vi.fn().mockResolvedValue(undefined)}
        onLogout={vi.fn()}
        onProfileUpdated={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe("Navigation du pointage (route, Navbar et rôles)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(["PROFESSEUR", "SECRETAIRE"] as const)(
    "affiche le lien « Pointage » dans la Navbar pour le rôle %s",
    (role) => {
      render(
        <MemoryRouter initialEntries={["/"]}>
          <Navbar user={fabriquerUser(role)} onLogout={vi.fn()} />
        </MemoryRouter>,
      );

      const liens = screen.getAllByRole("link", { name: "Pointage" });
      expect(liens.some((l) => l.getAttribute("href") === "/pointage")).toBe(
        true,
      );
    },
  );

  it.each(["ELEVE", "COMPTABLE", "PARENT"] as const)(
    "masque le lien « Pointage » de la Navbar pour le rôle %s",
    (role) => {
      render(
        <MemoryRouter initialEntries={["/"]}>
          <Navbar user={fabriquerUser(role)} onLogout={vi.fn()} />
        </MemoryRouter>,
      );

      expect(
        screen.queryByRole("link", { name: "Pointage" }),
      ).not.toBeInTheDocument();
    },
  );

  it("affiche le lien « Pointage » dans le menu mobile ouvert pour un secrétaire", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar user={fabriquerUser("SECRETAIRE")} onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Ouvrir le menu" }));
    const liens = await screen.findAllByRole("link", { name: "Pointage" });
    expect(liens.length).toBeGreaterThanOrEqual(2);
    expect(liens.every((l) => l.getAttribute("href") === "/pointage")).toBe(true);
  });

  it("autorise un professeur sur /pointage et affiche sa vue professeur", async () => {
    rendreRoutePointage(fabriquerUser("PROFESSEUR"));

    expect(await screen.findByText("Mon pointage du jour")).toBeInTheDocument();
    expect(screen.getByText("Mon historique")).toBeInTheDocument();
    expect(
      screen.queryByText("Repère page d’accueil"),
    ).not.toBeInTheDocument();
  });

  it.each(["SECRETAIRE", "DIRECTEUR"] as const)(
    "autorise le rôle %s sur /pointage et affiche la vue gestion",
    async (role) => {
      rendreRoutePointage(fabriquerUser(role));

      expect(
        await screen.findByText("Enregistrer un pointage manuel"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Retour au tableau de bord" }),
      ).toHaveAttribute("href", "/");
    },
  );

  it("ramène le directeur au tableau de bord via « Retour au tableau de bord »", async () => {
    const user = userEvent.setup();
    rendreRoutePointage(fabriquerUser("DIRECTEUR"));

    const lienRetour = await screen.findByRole("link", {
      name: "Retour au tableau de bord",
    });
    await user.click(lienRetour);

    expect(
      await screen.findByText("Repère tableau de bord directeur"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByText("Enregistrer un pointage manuel"),
      ).not.toBeInTheDocument();
    });
  });

  it.each(["ELEVE", "COMPTABLE", "PARENT"] as const)(
    "redirige le rôle %s hors de /pointage vers « / »",
    async (role) => {
      rendreRoutePointage(fabriquerUser(role));

      expect(
        await screen.findByText("Repère page d’accueil"),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Mon pointage du jour"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText("Enregistrer un pointage manuel"),
      ).not.toBeInTheDocument();
    },
  );

  it("redirige un visiteur non authentifié hors de /pointage", async () => {
    rendreRoutePointage(null);

    expect(
      await screen.findByText("Repère page de connexion"),
    ).toBeInTheDocument();
  });
});
