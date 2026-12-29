import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ListEleve from "./ListEleve";
import { get, post } from "../services/api";

vi.mock("../services/api", () => ({
  get: vi.fn(),
  post: vi.fn(),
}));

const elevesBase = [
  {
    id: "e1",
    utilisateurId: "u1",
    classeId: "classe-1",
    matricule: "MAT-2026-00010",
    dateNaissance: "2012-01-10",
    lieuNaissance: "Tana",
    sexe: "F",
    statutInscription: "EN_ATTENTE",
    utilisateur: {
      id: "u1",
      nom: "Rakoto",
      prenom: "Alice",
      email: "alice@ecole.mg",
      role: "ELEVE",
    },
    classe: { id: "classe-1", nom: "6ème A", anneeScolaire: "2026-2027" },
  },
  {
    id: "e2",
    utilisateurId: "u2",
    classeId: null,
    matricule: "MAT-2026-00011",
    dateNaissance: null,
    lieuNaissance: null,
    sexe: null,
    statutInscription: "EN_ATTENTE",
    utilisateur: {
      id: "u2",
      nom: "Rabe",
      prenom: "Bob",
      email: "bob@ecole.mg",
      role: "ELEVE",
    },
    classe: null,
  },
  {
    id: "e3",
    utilisateurId: "u3",
    classeId: "classe-1",
    matricule: "MAT-2026-00009",
    dateNaissance: "2012-05-12",
    lieuNaissance: "Tana",
    sexe: "M",
    statutInscription: "NON_INSCRIT",
    motifRefus: "Dossier incomplet",
    utilisateur: {
      id: "u3",
      nom: "Nirina",
      prenom: "Carla",
      email: "carla@ecole.mg",
      role: "ELEVE",
    },
    classe: { id: "classe-1", nom: "6ème A", anneeScolaire: "2026-2027" },
  },
];

describe("ListEleve — validation via route dédiée et scoping", () => {
  const getMock = vi.mocked(get);
  const postMock = vi.mocked(post);

  const configurerMocks = (role: string) => {
    getMock.mockImplementation((url: string) => {
      if (url === "/auth/profile") {
        return Promise.resolve({
          id: "u-profil",
          role,
          etablissementId: "etab-1",
        } as never);
      }
      if (url.startsWith("/classe")) {
        return Promise.resolve([
          { id: "classe-1", nom: "6ème A", anneeScolaire: "2026-2027" },
        ] as never);
      }
      if (url.startsWith("/eleve?")) {
        return Promise.resolve({
          data: elevesBase,
          total: 3,
          page: 1,
          limit: 6,
          totalPages: 1,
        } as never);
      }
      return Promise.resolve({} as never);
    });
  };

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "jwt-admin");
    vi.clearAllMocks();
    configurerMocks("DIRECTEUR");
    postMock.mockResolvedValue({
      ...elevesBase[0],
      statutInscription: "INSCRIT",
      message: "Élève inscrit",
    } as never);
  });

  it("affiche le bouton uniquement aux admins pour EN_ATTENTE et appelle POST /eleve/:id/valider avec la classe", async () => {
    const user = userEvent.setup();
    render(<ListEleve />);

    const boutons = await screen.findAllByRole("button", {
      name: "Valider Inscription",
    });
    expect(boutons).toHaveLength(2);

    await user.click(boutons[0]);

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith(
        "/eleve/e1/valider",
        { classeId: "classe-1" },
        true,
      ),
    );
    expect(await screen.findByText(/Matricule : MAT-2026-00010/)).toBeInTheDocument();
    expect(screen.queryByText("NON_INSCRT")).not.toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Non inscrit" }),
    ).toHaveValue("NON_INSCRIT");
  });

  it("guide vers l'onglet Inscriptions quand aucune classe n'est affectée (sans appel API)", async () => {
    const user = userEvent.setup();
    render(<ListEleve />);

    const boutons = await screen.findAllByRole("button", {
      name: "Valider Inscription",
    });
    await user.click(boutons[1]);

    expect(await screen.findByText(/Aucune classe n'est affectée/)).toBeInTheDocument();
    expect(postMock).not.toHaveBeenCalled();
  });

  it("n'affiche pas le bouton de validation à un professeur et affiche le motif de refus", async () => {
    configurerMocks("PROFESSEUR");
    render(<ListEleve />);

    await screen.findByText(/Alice Rakoto/);
    expect(
      screen.queryByRole("button", { name: "Valider Inscription" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Motif : Dossier incomplet")).toBeInTheDocument();
  });

  it("filtre avec la valeur d'enum NON_INSCRIT (sans coquille)", async () => {
    const user = userEvent.setup();
    render(<ListEleve />);

    await screen.findByText(/Alice Rakoto/);
    await user.selectOptions(
      screen.getByLabelText("Filtrer par statut d’inscription"),
      "NON_INSCRIT",
    );

    await waitFor(() =>
      expect(
        getMock.mock.calls.some(
          ([url]) =>
            typeof url === "string" &&
            url.includes("statutInscription=NON_INSCRIT"),
        ),
      ).toBe(true),
    );
  });
});
