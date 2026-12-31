import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ListEleve from "./ListEleve";
import { get, post, telechargerFichier, upload } from "../services/api";

vi.mock("../services/api", () => ({
  get: vi.fn(),
  post: vi.fn(),
  upload: vi.fn(),
  telechargerFichier: vi.fn(),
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

  describe("import/export CSV", () => {
    const uploadMock = vi.mocked(upload);
    const telechargerMock = vi.mocked(telechargerFichier);

    beforeEach(() => {
      telechargerMock.mockResolvedValue({
        blob: new Blob(["matricule;nom"], { type: "text/csv" }),
        nomFichier: "eleves-tous.csv",
      });
      uploadMock.mockResolvedValue({ importes: 1, erreurs: [] });
      vi.stubGlobal("URL", {
        ...URL,
        createObjectURL: vi.fn().mockReturnValue("blob:csv-url"),
        revokeObjectURL: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("masque l'import/export CSV à un professeur et l'affiche au secrétaire et au directeur", async () => {
      configurerMocks("PROFESSEUR");
      const { unmount } = render(<ListEleve />);
      await screen.findByText(/Alice Rakoto/);
      expect(screen.queryByRole("button", { name: "Exporter CSV" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Importer CSV" })).not.toBeInTheDocument();
      unmount();

      configurerMocks("SECRETAIRE");
      render(<ListEleve />);
      expect(await screen.findByRole("button", { name: "Exporter CSV" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Importer CSV" })).toBeInTheDocument();
    });

    it("exporte tout l'établissement sans filtre puis uniquement la classe filtrée", async () => {
      const user = userEvent.setup();
      render(<ListEleve />);

      const btnExport = await screen.findByRole("button", { name: "Exporter CSV" });
      await user.click(btnExport);

      await waitFor(() =>
        expect(telechargerMock).toHaveBeenCalledWith("/eleve/export/csv", "eleves-tous.csv")
      );
      expect(URL.createObjectURL).toHaveBeenCalled();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:csv-url");

      telechargerMock.mockResolvedValueOnce({
        blob: new Blob(["matricule;nom"], { type: "text/csv" }),
        nomFichier: "eleves-6eme-a.csv",
      });
      await user.selectOptions(screen.getByLabelText("Filtrer par classe"), "classe-1");
      await user.click(screen.getByRole("button", { name: "Exporter CSV" }));

      await waitFor(() =>
        expect(telechargerMock).toHaveBeenLastCalledWith(
          "/eleve/export/csv?classeId=classe-1",
          "eleves-tous.csv"
        )
      );
    });

    it("affiche l'erreur renvoyée par l'export CSV en français", async () => {
      const user = userEvent.setup();
      telechargerMock.mockRejectedValueOnce(new Error("Classe introuvable dans cet établissement"));
      render(<ListEleve />);

      await user.click(await screen.findByRole("button", { name: "Exporter CSV" }));
      expect(await screen.findByText("Classe introuvable dans cet établissement")).toBeInTheDocument();
    });

    it("exige la sélection d'un fichier avant d'importer", async () => {
      const user = userEvent.setup();
      render(<ListEleve />);

      await user.click(await screen.findByRole("button", { name: "Importer CSV" }));
      expect(
        await screen.findByText("Veuillez sélectionner un fichier CSV à importer.")
      ).toBeInTheDocument();
      expect(uploadMock).not.toHaveBeenCalled();
    });

    it("importe le CSV en multipart avec la classe choisie, affiche le bilan par ligne et recharge la liste", async () => {
      const user = userEvent.setup();
      uploadMock.mockResolvedValueOnce({
        importes: 2,
        erreurs: [
          { ligne: 3, message: "Un compte existe déjà avec cet email" },
          { ligne: 5, message: "Email invalide" },
        ],
      });
      render(<ListEleve />);

      await screen.findByText(/Alice Rakoto/);
      const nbAppelsAvant = getMock.mock.calls.filter(([u]) =>
        String(u).startsWith("/eleve?")
      ).length;

      const fichier = new File(["nom;prenom;email\nRakoto;Alice;a@b.mg"], "eleves.csv", {
        type: "text/csv",
      });
      await user.upload(screen.getByLabelText("Fichier CSV à importer"), fichier);
      await user.selectOptions(
        screen.getByLabelText("Classe de destination de l'import"),
        "classe-1"
      );
      await user.click(screen.getByRole("button", { name: "Importer CSV" }));

      await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1));
      const [urlAppelee, formDataAppele] = uploadMock.mock.calls[0];
      expect(urlAppelee).toBe("/eleve/import/csv?classeId=classe-1");
      expect(formDataAppele).toBeInstanceOf(FormData);
      const fichierRecu = (formDataAppele as FormData).get("file") as File;
      expect(fichierRecu?.name).toBe("eleves.csv");

      expect(await screen.findByText("2 élève(s) importé(s) avec succès.")).toBeInTheDocument();
      expect(screen.getByText("2 ligne(s) n'ont pas pu être importées :")).toBeInTheDocument();
      expect(
        screen.getByText("Ligne 3 : Un compte existe déjà avec cet email")
      ).toBeInTheDocument();
      expect(screen.getByText("Ligne 5 : Email invalide")).toBeInTheDocument();

      await waitFor(() => {
        const nbAppelsApres = getMock.mock.calls.filter(([u]) =>
          String(u).startsWith("/eleve?")
        ).length;
        expect(nbAppelsApres).toBeGreaterThan(nbAppelsAvant);
      });
    });

    it("importe sans paramètre classeId quand aucune classe n'est choisie et propage les erreurs HTTP", async () => {
      const user = userEvent.setup();
      uploadMock.mockRejectedValueOnce(new Error("Le fichier CSV dépasse la taille maximale autorisée de 2 Mo"));
      render(<ListEleve />);

      const inputFichier = await screen.findByLabelText("Fichier CSV à importer");
      await user.upload(
        inputFichier,
        new File(["nom;prenom;email"], "gros.csv", { type: "text/csv" })
      );
      await user.click(screen.getByRole("button", { name: "Importer CSV" }));

      await waitFor(() =>
        expect(uploadMock).toHaveBeenCalledWith("/eleve/import/csv", expect.any(FormData))
      );
      expect(
        await screen.findByText("Le fichier CSV dépasse la taille maximale autorisée de 2 Mo")
      ).toBeInTheDocument();
    });
  });
});
