import { render, screen, waitFor } from "@testing-library/react";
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
