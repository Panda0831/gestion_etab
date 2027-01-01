import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DirectorDashboard from "./DirectorDashboard";
import { del, get, patch, post } from "../../services/api";
import type { User } from "../../types/auth";
import { jsonResponse, mockFetch } from "../../test/fixtures";

vi.mock("../../services/api", () => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
}));

const directeur: User = {
  id: "dir-1",
  nom: "Directeur",
  prenom: "Paul",
  email: "dir@ecole.mg",
  role: "DIRECTEUR",
  etablissement: { id: "etab-1", nom: "Lycée Test" },
};

describe("DirectorDashboard — onglet Inscriptions & Admissions (item 7)", () => {
  const getMock = vi.mocked(get);
  const postMock = vi.mocked(post);
  let admissionsServeur: Array<Record<string, unknown>>;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "jwt-dir");
    vi.clearAllMocks();
    mockFetch(() => jsonResponse([]));

    admissionsServeur = [
      {
        id: "adm-1",
        nom: "Rakoto",
        prenom: "Mialisoa",
        email: "mialisoa@ecole.mg",
        telephoneParent: "0340000000",
        parentNom: "Marie Rakoto",
        dateNaissance: "2011-03-14",
        matricule: "MAT-2026-00030",
        statut: "EN_ATTENTE",
      },
      {
        id: "adm-2",
        nom: "Rabe",
        prenom: "Tojo",
        email: "tojo@ecole.mg",
        telephoneParent: "0341111111",
        parentNom: "Paul Rabe",
        dateNaissance: "2012-06-20",
        matricule: "MAT-2026-00031",
        statut: "EN_ATTENTE",
      },
    ];

    getMock.mockImplementation((url: string) => {
      const path = url.split("?")[0];
      if (path === "/etablissement/etab-1") {
        return Promise.resolve({
          id: "etab-1",
          nom: "Lycée Test",
          type: "LYCEE",
          adresse: "",
          telephone: "",
          email: "",
        } as never);
      }
      if (path === "/niveau") {
        return Promise.resolve([
          { id: "niv-1", nom: "6ème", etablissementId: "etab-1" },
        ] as never);
      }
      if (path === "/classe") {
        return Promise.resolve([
          {
            id: "classe-1",
            nom: "6ème A",
            anneeScolaire: "2026-2027",
            niveauId: "niv-1",
            _count: { eleves: 5 },
          },
        ] as never);
      }
      if (path === "/eleve/admissions") {
        return Promise.resolve([...admissionsServeur] as never);
      }
      if (path === "/dashboard/stats") {
        return Promise.resolve({
          totalEleves: 5,
          totalProfesseurs: 2,
          totalClasses: 1,
          tauxAbsenteisme: 0,
          demandesEnAttente: admissionsServeur.length,
        } as never);
      }
      if (path === "/parametre-notation/etablissement/etab-1") {
        return Promise.resolve({ id: "param-1" } as never);
      }
      return Promise.resolve([] as never);
    });

    postMock.mockImplementation((url: string, body: unknown) => {
      const payload = body as { classeId?: string; motif?: string };
      if (url.endsWith("/valider")) {
        const id = url.split("/")[2];
        admissionsServeur = admissionsServeur.filter((a) => a.id !== id);
        return Promise.resolve({
          id,
          statutInscription: "INSCRIT",
          classeId: payload.classeId,
          matricule: "MAT-2026-00030",
          motifRefus: null,
          message: "Élève inscrit et affecté à la classe 6ème A",
        } as never);
      }
      if (url.endsWith("/refuser")) {
        const id = url.split("/")[2];
        admissionsServeur = admissionsServeur.filter((a) => a.id !== id);
        return Promise.resolve({
          id,
          statutInscription: "NON_INSCRIT",
          motifRefus: payload.motif,
        } as never);
      }
      return Promise.resolve({} as never);
    });

    vi.mocked(patch).mockResolvedValue({} as never);
    vi.mocked(del).mockResolvedValue({} as never);
  });

  const ouvrirAdmissions = async (user: ReturnType<typeof userEvent.setup>) => {
    render(
      <MemoryRouter>
        <DirectorDashboard user={directeur} onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    await screen.findByRole("button", { name: /Inscriptions & Admissions/ });
    await user.click(
      screen.getByRole("button", { name: /Inscriptions & Admissions/ }),
    );
    await screen.findByText("Mialisoa Rakoto");
  };

  it("exige un motif non vide côté client sans window.prompt ni appel réseau", async () => {
    const promptSpy = vi.spyOn(window, "prompt");
    const user = userEvent.setup();
    await ouvrirAdmissions(user);

    await user.click(screen.getByText("Mialisoa Rakoto"));
    expect(screen.getByText("Matricule provisoire :").parentElement).toHaveTextContent(
      "MAT-2026-00030",
    );

    await user.click(screen.getByRole("button", { name: /^Refuser$/ }));

    expect(
      await screen.findByText(
        "Veuillez saisir un motif de refus avant de refuser la demande.",
      ),
    ).toBeInTheDocument();
    expect(promptSpy).not.toHaveBeenCalled();
    expect(postMock).not.toHaveBeenCalled();
  });

  it("appelle POST /eleve/:id/refuser avec le motif trimé et retire la demande de la liste", async () => {
    const user = userEvent.setup();
    await ouvrirAdmissions(user);

    await user.click(screen.getByText("Mialisoa Rakoto"));
    await user.type(
      screen.getByLabelText(/Motif du refus \(obligatoire pour refuser\)/),
      "  Acte de naissance manquant  ",
    );
    await user.click(screen.getByRole("button", { name: /^Refuser$/ }));

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith(
        "/eleve/adm-1/refuser",
        { motif: "Acte de naissance manquant" },
      ),
    );
    expect(
      await screen.findByText(
        "La demande d'inscription a été refusée avec le motif indiqué.",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("Mialisoa Rakoto")).not.toBeInTheDocument(),
    );
  });

  it("valide via /valider avec la classe choisie et affiche le matricule confirmé", async () => {
    const user = userEvent.setup();
    await ouvrirAdmissions(user);

    await user.click(screen.getByText("Mialisoa Rakoto"));
    await user.selectOptions(
      screen.getByLabelText("Affecter à une classe pour valider :"),
      "classe-1",
    );
    await user.click(
      screen.getByRole("button", { name: /Valider l'inscription/ }),
    );

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith(
        "/eleve/adm-1/valider",
        { classeId: "classe-1" },
      ),
    );
    expect(
      await screen.findByText(/Matricule : MAT-2026-00030/),
    ).toBeInTheDocument();
  });

  it("affiche un lien « Pointage » vers /pointage dans la barre latérale du directeur", async () => {
    render(
      <MemoryRouter>
        <DirectorDashboard user={directeur} onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    const lien = await screen.findByRole("link", { name: "Pointage" });
    expect(lien).toHaveAttribute("href", "/pointage");
    expect(lien).toHaveClass("dir-nav-item");

    const boutonPersonnel = screen.getByRole("button", {
      name: "Gestion du personnel",
    });
    expect(
      boutonPersonnel.compareDocumentPosition(lien) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("DirectorDashboard — liste, recherche et filtres du personnel", () => {
  const getMock = vi.mocked(get);
  const postMock = vi.mocked(post);
  const patchMock = vi.mocked(patch);

  const utilisateursBase = [
    {
      id: "dir-1",
      nom: "Directeur",
      prenom: "Paul",
      email: "dir@ecole.mg",
      telephone: "0300000000",
      role: "DIRECTEUR",
      actif: true,
    },
    {
      id: "u-prof-1",
      nom: "Rakoto",
      prenom: "Jean",
      email: "jean.rakoto@ecole.mg",
      telephone: "0341111111",
      role: "PROFESSEUR",
      actif: true,
    },
    {
      id: "u-prof-2",
      nom: "Rasoamalala",
      prenom: "Éliane",
      email: "eliane.r@ecole.mg",
      telephone: "0322222222",
      role: "PROFESSEUR",
      actif: false,
    },
    {
      id: "u-sec-1",
      nom: "Randria",
      prenom: "Lala",
      email: "lala.randria@ecole.mg",
      telephone: "0333333333",
      role: "SECRETAIRE",
      actif: true,
    },
    {
      id: "u-comp-1",
      nom: "Rajaona",
      prenom: "Soa",
      email: "soa.rajaona@ecole.mg",
      telephone: "0344444444",
      role: "COMPTABLE",
      actif: true,
    },
    {
      id: "u-eleve-1",
      nom: "Andria",
      prenom: "Tino",
      email: "tino@eleve.mg",
      role: "ELEVE",
      actif: true,
    },
    {
      id: "u-parent-1",
      nom: "Ravao",
      prenom: "Mila",
      email: "mila.parent@ecole.mg",
      role: "PARENT",
      actif: true,
    },
  ];

  let utilisateursServeur: Array<Record<string, unknown>>;

  const configurerGet = () => {
    getMock.mockImplementation((url: string) => {
      const path = url.split("?")[0];
      if (path === "/etablissement/etab-1") {
        return Promise.resolve({
          id: "etab-1",
          nom: "Lycée Test",
          type: "LYCEE",
        } as never);
      }
      if (path === "/utilisateur") {
        return Promise.resolve([...utilisateursServeur] as never);
      }
      if (path === "/dashboard/stats") {
        return Promise.resolve({
          totalEleves: 5,
          totalProfesseurs: 2,
          totalClasses: 1,
          tauxAbsenteisme: 0,
          demandesEnAttente: 0,
        } as never);
      }
      return Promise.resolve([] as never);
    });
  };

  const ouvrirOngletPersonnel = async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DirectorDashboard user={directeur} onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole("button", { name: "Gestion du personnel" }),
    );
    await screen.findByRole("heading", { name: "Membres du personnel" });
    await screen.findByText("Jean Rakoto");
    return user;
  };

  const nomsCartesPersonnel = (): string[] =>
    Array.from(document.querySelectorAll(".staff-card-row h4")).map(
      (h) => h.textContent?.trim() ?? "",
    );

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "jwt-dir");
    vi.clearAllMocks();
    mockFetch(() => jsonResponse([]));
    utilisateursServeur = utilisateursBase.map((u) => ({ ...u }));
    configurerGet();

    postMock.mockImplementation((url: string, body: unknown) => {
      if (url === "/auth/register") {
        const payload = body as Record<string, unknown>;
        return Promise.resolve({
          utilisateur: {
            id: "u-new-staff",
            nom: payload.nom,
            prenom: payload.prenom,
            email: payload.email,
            telephone: payload.telephone,
            role: payload.role,
            actif: true,
          },
        } as never);
      }
      return Promise.resolve({} as never);
    });
    patchMock.mockImplementation((url: string, body: unknown) => {
      const id = url.split("/")[2];
      const actif = (body as { actif?: boolean })?.actif;
      return Promise.resolve({ id, actif } as never);
    });
  });

  it("n'affiche que les rôles du personnel (hors directeur, élèves, parents) et le filtre rôle par défaut « Tout le personnel »", async () => {
    await ouvrirOngletPersonnel();

    expect(nomsCartesPersonnel()).toEqual([
      "Jean Rakoto",
      "Éliane Rasoamalala",
      "Lala Randria",
      "Soa Rajaona",
    ]);
    expect(screen.queryByText("Tino Andria")).not.toBeInTheDocument();
    expect(screen.queryByText("Mila Ravao")).not.toBeInTheDocument();

    const selectRole = screen.getByLabelText("Filtrer par rôle") as HTMLSelectElement;
    expect(selectRole.value).toBe("TOUS");
    expect(
      selectRole.options[selectRole.selectedIndex].textContent,
    ).toBe("Tout le personnel");
    expect(screen.getByText("4 sur 4 membres")).toBeInTheDocument();
  });

  it("recherche instantanément sans tenir compte de la casse ni des accents (nom, prénom, email, téléphone)", async () => {
    await ouvrirOngletPersonnel();
    const input = screen.getByLabelText("Rechercher un collaborateur");

    // Nom en majuscules
    fireEvent.change(input, { target: { value: "RAKOTO" } });
    expect(nomsCartesPersonnel()).toEqual(["Jean Rakoto"]);
    expect(screen.getByText("1 sur 4 membres")).toBeInTheDocument();

    // Prénom accentué cherché sans accent
    fireEvent.change(input, { target: { value: "eliane" } });
    expect(nomsCartesPersonnel()).toEqual(["Éliane Rasoamalala"]);

    // Prénom sans accent cherché avec accent (et casse mixte)
    fireEvent.change(input, { target: { value: "ÉLIANE" } });
    expect(nomsCartesPersonnel()).toEqual(["Éliane Rasoamalala"]);

    // Téléphone partiel
    fireEvent.change(input, { target: { value: "0344444" } });
    expect(nomsCartesPersonnel()).toEqual(["Soa Rajaona"]);

    // Email partiel
    fireEvent.change(input, { target: { value: "LALA.RANDRIA@" } });
    expect(nomsCartesPersonnel()).toEqual(["Lala Randria"]);

    // Recherche avec espaces autour (sous-chaîne : « soa » figure aussi dans « Rasoamalala »)
    fireEvent.change(input, { target: { value: "   soa   " } });
    expect(nomsCartesPersonnel()).toEqual([
      "Éliane Rasoamalala",
      "Soa Rajaona",
    ]);
    fireEvent.change(input, { target: { value: "   soa rajaona   " } });
    expect(nomsCartesPersonnel()).toEqual(["Soa Rajaona"]);

    // Ordre « prénom nom » tel qu'affiché sur la carte
    fireEvent.change(input, { target: { value: "Jean Rakoto" } });
    expect(nomsCartesPersonnel()).toEqual(["Jean Rakoto"]);
  });

  it("filtre par rôle et combine rôle + statut + recherche", async () => {
    await ouvrirOngletPersonnel();
    const selectRole = screen.getByLabelText("Filtrer par rôle");
    const selectStatut = screen.getByLabelText("Filtrer par statut");

    fireEvent.change(selectRole, { target: { value: "PROFESSEUR" } });
    expect(nomsCartesPersonnel()).toEqual([
      "Jean Rakoto",
      "Éliane Rasoamalala",
    ]);
    expect(screen.getByText("2 sur 4 membres")).toBeInTheDocument();

    fireEvent.change(selectStatut, { target: { value: "ACTIF" } });
    expect(nomsCartesPersonnel()).toEqual(["Jean Rakoto"]);

    fireEvent.change(selectRole, { target: { value: "SECRETAIRE" } });
    // Secrétaire actif correspond à la combinaison
    expect(nomsCartesPersonnel()).toEqual(["Lala Randria"]);
    fireEvent.change(selectStatut, { target: { value: "INACTIF" } });
    expect(nomsCartesPersonnel()).toEqual([]);

    fireEvent.change(selectStatut, { target: { value: "TOUS" } });
    expect(nomsCartesPersonnel()).toEqual(["Lala Randria"]);

    fireEvent.change(selectRole, { target: { value: "COMPTABLE" } });
    expect(nomsCartesPersonnel()).toEqual(["Soa Rajaona"]);

    fireEvent.change(selectRole, { target: { value: "TOUS" } });
    expect(nomsCartesPersonnel()).toHaveLength(4);
  });

  it("filtre par statut Tous / Actifs / Désactivés", async () => {
    await ouvrirOngletPersonnel();
    const selectStatut = screen.getByLabelText("Filtrer par statut");

    fireEvent.change(selectStatut, { target: { value: "INACTIF" } });
    expect(nomsCartesPersonnel()).toEqual(["Éliane Rasoamalala"]);
    expect(screen.getByText("Désactivé")).toBeInTheDocument();
    expect(screen.getByText("1 sur 4 membres")).toBeInTheDocument();

    fireEvent.change(selectStatut, { target: { value: "ACTIF" } });
    expect(nomsCartesPersonnel()).toEqual([
      "Jean Rakoto",
      "Lala Randria",
      "Soa Rajaona",
    ]);
    expect(screen.getByText("3 sur 4 membres")).toBeInTheDocument();

    fireEvent.change(selectStatut, { target: { value: "TOUS" } });
    expect(nomsCartesPersonnel()).toHaveLength(4);
    expect(screen.getByText("4 sur 4 membres")).toBeInTheDocument();
  });

  it("affiche l'état vide quand aucun résultat ne correspond et réinitialise depuis l'état vide", async () => {
    await ouvrirOngletPersonnel();

    fireEvent.change(screen.getByLabelText("Rechercher un collaborateur"), {
      target: { value: "introuvable-xyz" },
    });
    expect(
      await screen.findByText(
        "Aucun membre du personnel ne correspond à votre recherche.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("0 sur 4 membres")).toBeInTheDocument();

    const conteneurVide = screen
      .getByText("Aucun membre du personnel ne correspond à votre recherche.")
      .closest(".staff-etat-vide") as HTMLElement;
    await userEvent.click(
      within(conteneurVide).getByRole("button", {
        name: "Réinitialiser les filtres",
      }),
    );

    expect(nomsCartesPersonnel()).toHaveLength(4);
    expect(
      (screen.getByLabelText("Rechercher un collaborateur") as HTMLInputElement)
        .value,
    ).toBe("");
    expect(screen.getByText("4 sur 4 membres")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Réinitialiser les filtres" }),
    ).not.toBeInTheDocument();
  });

  it("réinitialise les filtres via le bouton de la barre de filtres", async () => {
    const user = await ouvrirOngletPersonnel();

    fireEvent.change(screen.getByLabelText("Filtrer par rôle"), {
      target: { value: "PROFESSEUR" },
    });
    fireEvent.change(screen.getByLabelText("Filtrer par statut"), {
      target: { value: "ACTIF" },
    });
    expect(nomsCartesPersonnel()).toEqual(["Jean Rakoto"]);

    await user.click(
      screen.getByRole("button", { name: "Réinitialiser les filtres" }),
    );
    expect(nomsCartesPersonnel()).toHaveLength(4);
    expect(
      (screen.getByLabelText("Filtrer par rôle") as HTMLSelectElement).value,
    ).toBe("TOUS");
    expect(
      (screen.getByLabelText("Filtrer par statut") as HTMLSelectElement).value,
    ).toBe("TOUS");
  });

  it("réinitialise les filtres actifs après l'ajout d'un collaborateur pour le rendre visible", async () => {
    const user = await ouvrirOngletPersonnel();

    // Filtrer pour ne montrer que la secrétaire
    fireEvent.change(screen.getByLabelText("Filtrer par rôle"), {
      target: { value: "SECRETAIRE" },
    });
    fireEvent.change(screen.getByLabelText("Rechercher un collaborateur"), {
      target: { value: "randria" },
    });
    expect(nomsCartesPersonnel()).toEqual(["Lala Randria"]);

    await user.type(screen.getByLabelText("Nom"), "Volatiana");
    await user.type(screen.getByLabelText("Prénom"), "Naina");
    await user.type(
      screen.getByLabelText("Adresse email professionnelle"),
      "naina.volatiana@ecole.mg",
    );
    await user.click(
      screen.getByRole("button", { name: "Enregistrer le collaborateur" }),
    );

    expect(
      await screen.findByText(
        "Nouveau membre du personnel ajouté avec succès.",
      ),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(nomsCartesPersonnel()).toContain("Naina Volatiana");
    });
    // Filtres remis à zéro : les 4 membres initiaux + le nouveau sont affichés
    expect(nomsCartesPersonnel()).toHaveLength(5);
    expect(screen.getByText("5 sur 5 membres")).toBeInTheDocument();
    expect(
      (screen.getByLabelText("Rechercher un collaborateur") as HTMLInputElement)
        .value,
    ).toBe("");
  });

  it("met à jour la liste filtrée lors de la désactivation d'un compte affiché sous le filtre Actifs", async () => {
    const user = await ouvrirOngletPersonnel();

    fireEvent.change(screen.getByLabelText("Filtrer par statut"), {
      target: { value: "ACTIF" },
    });
    expect(nomsCartesPersonnel()).toHaveLength(3);

    const ligneJean = screen
      .getByText("Jean Rakoto")
      .closest(".staff-card-row") as HTMLElement;
    await user.click(
      within(ligneJean).getByRole("button", { name: "Désactiver" }),
    );

    await waitFor(() => {
      expect(nomsCartesPersonnel()).toEqual(["Lala Randria", "Soa Rajaona"]);
    });
    expect(screen.getByText("2 sur 4 membres")).toBeInTheDocument();
    expect(patchMock).toHaveBeenCalledWith("/utilisateur/u-prof-1/statut", {
      actif: false,
    });
  });

  it("affiche un état vide dédié quand l'établissement n'a aucun personnel", async () => {
    utilisateursServeur = utilisateursBase.filter(
      (u) => u.role === "DIRECTEUR" || u.role === "ELEVE",
    );
    render(
      <MemoryRouter>
        <DirectorDashboard user={directeur} onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Gestion du personnel" }),
    );

    expect(
      await screen.findByText("Aucun membre du personnel enregistré."),
    ).toBeInTheDocument();
    expect(screen.getByText("0 sur 0 membres")).toBeInTheDocument();
  });
});
