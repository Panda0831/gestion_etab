import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Inscription from "./Inscription";
import { get, post } from "../services/api";
import { jsonResponse, mockFetch } from "../test/fixtures";

vi.mock("../services/api", () => ({
  get: vi.fn(),
  post: vi.fn(),
}));

describe("Inscription — parcours élève sans matricule figé", () => {
  const getMock = vi.mocked(get);
  const postMock = vi.mocked(post);

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("etablissementId", "etab-1");
    vi.clearAllMocks();

    mockFetch(() => jsonResponse([]));
    getMock.mockImplementation((url: string) => {
      if (url.startsWith("/classe")) {
        return Promise.resolve([
          {
            id: "classe-1",
            nom: "6ème A",
            anneeScolaire: "2026-2027",
            niveauId: "niv-1",
          },
        ] as never);
      }
      return Promise.resolve([] as never);
    });

    postMock.mockImplementation((url: string) => {
      if (url === "/auth/register") {
        return Promise.resolve({ utilisateur: { id: "u-eleve-1" } } as never);
      }
      if (url === "/parent") {
        return Promise.resolve({ id: "parent-1" } as never);
      }
      if (url === "/eleve") {
        return Promise.resolve({
          id: "eleve-1",
          matricule: "MAT-2026-00042",
          statutInscription: "EN_ATTENTE",
        } as never);
      }
      return Promise.resolve({} as never);
    });
  });

  it("filtre les classes par établissement, n'envoie aucun matricule et affiche le matricule retourné", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Inscription />
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole("button", { name: "Inscription Élève & Parent" }),
    );

    await screen.findByLabelText("Adresse email du Parent");
    await waitFor(() =>
      expect(getMock).toHaveBeenCalledWith(
        "/classe?etablissementId=etab-1",
        false,
      ),
    );

    await user.type(screen.getByLabelText("Prénom"), "Marie");
    await user.type(screen.getByLabelText("Nom"), "Rakoto");
    await user.type(
      screen.getByLabelText("Adresse email du Parent"),
      "marie.parent@ecole.mg",
    );
    await user.type(screen.getByLabelText("Mot de passe"), "Secret123!");
    await user.type(screen.getByLabelText("Confirmer"), "Secret123!");

    await user.click(
      screen.getByRole("button", {
        name: "Suivant : Informations de l'élève",
      }),
    );

    await screen.findByLabelText("Prénom de l'élève");
    expect(postMock).toHaveBeenCalledWith(
      "/auth/register",
      expect.objectContaining({
        role: "PARENT",
        email: "marie.parent@ecole.mg",
        etablissementId: "etab-1",
      }),
      false,
    );

    await user.type(screen.getByLabelText("Prénom de l'élève"), "Alice");
    await user.type(screen.getByLabelText("Nom de l'élève"), "Rakoto");
    await user.type(
      screen.getByLabelText("Email de l'élève"),
      "alice.eleve@ecole.mg",
    );
    await user.type(
      screen.getByLabelText("Mot de passe élève"),
      "Secret123!",
    );
    await user.type(
      screen.getByLabelText("Confirmer mot de passe"),
      "Secret123!",
    );
    fireEvent.change(screen.getByLabelText("Date de naissance"), {
      target: { value: "2012-04-10" },
    });
    await user.type(
      screen.getByLabelText("Lieu de naissance"),
      "Antananarivo",
    );
    await user.selectOptions(screen.getByLabelText("Classe"), "classe-1");

    await user.click(
      screen.getByRole("button", { name: "Finaliser l'inscription" }),
    );

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith(
        "/eleve",
        expect.any(Object),
        false,
      ),
    );

    const appelEleve = postMock.mock.calls.find((c) => c[0] === "/eleve");
    expect(appelEleve).toBeDefined();
    const payload = appelEleve![1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("matricule");
    expect(payload).toEqual({
      utilisateurId: "u-eleve-1",
      classeId: "classe-1",
      parentId: "parent-1",
      dateNaissance: "2012-04-10",
      lieuNaissance: "Antananarivo",
      sexe: "M",
    });
    expect(JSON.stringify(payload)).not.toContain("3350");

    expect(await screen.findByText(/MAT-2026-00042/)).toBeInTheDocument();
    expect(
      screen.getByText(/en attente de validation par l'établissement/i),
    ).toBeInTheDocument();
  });
});
