import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import MonProfil from "./MonProfil";
import Navbar from "../../components/NavBar";
import { professeurLike, jsonResponse, mockFetch } from "./testHelpers";

vi.mock("../../services/communicationService", () => ({
  getCommunications: vi.fn().mockResolvedValue([]),
}));

const profilApi = {
  ...professeurLike,
  etablissementId: "etab-1",
  telephone: "+261340000000",
  actif: true,
  derniereConnexion: "2026-12-29T08:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const renderProfil = (
  onProfileUpdated = vi.fn(),
  user = professeurLike,
) =>
  render(
    <MemoryRouter>
      <MonProfil user={user} onProfileUpdated={onProfileUpdated} />
    </MemoryRouter>,
  );

describe("MonProfil (page /mon-profil)", () => {
  beforeEach(() => {
    localStorage.setItem("token", "jwt-session");
    mockFetch((url, init) => {
      if (url.endsWith("/auth/profile") && (!init?.method || init.method === "GET")) {
        return jsonResponse(profilApi);
      }
      return jsonResponse({}, 404);
    });
  });

  it("charge et affiche nom, prénom, téléphone depuis /auth/profile, avec email et rôle en lecture seule", async () => {
    renderProfil();

    await waitFor(() =>
      expect(screen.getByLabelText("Téléphone")).toHaveValue("+261340000000"),
    );
    expect(screen.getByLabelText("Nom")).toHaveValue("Rakoto");
    expect(screen.getByLabelText("Prénom")).toHaveValue("Jean");

    const email = screen.getByLabelText("Adresse email");
    expect(email).toHaveValue(professeurLike.email);
    expect(email).toBeDisabled();
    expect(screen.getByLabelText("Rôle")).toBeDisabled();

    expect(
      screen.getByRole("heading", { name: "Mon profil" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Retour à l’accueil/ }),
    ).toHaveAttribute("href", "/");
  });

  it("enregistre les modifications via PATCH /auth/profile et notifie le parent sans toucher au token", async () => {
    const user = userEvent.setup();
    const onProfileUpdated = vi.fn();

    mockFetch((url, init) => {
      if (url.endsWith("/auth/profile") && (!init?.method || init.method === "GET")) {
        return jsonResponse(profilApi);
      }
      if (url.endsWith("/auth/profile") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        expect(body).toEqual({
          nom: "Rabe",
          prenom: "Naina",
          telephone: "+261349998877",
        });
        expect(body).not.toHaveProperty("role");
        expect(body).not.toHaveProperty("email");
        expect(body).not.toHaveProperty("motDePasse");
        return jsonResponse({
          ...profilApi,
          nom: "Rabe",
          prenom: "Naina",
          telephone: "+261349998877",
        });
      }
      return jsonResponse({}, 404);
    });

    renderProfil(onProfileUpdated);

    await waitFor(() =>
      expect(screen.getByLabelText("Téléphone")).toHaveValue("+261340000000"),
    );

    const champNom = screen.getByLabelText("Nom");
    await user.clear(champNom);
    await user.type(champNom, "Rabe");
    const champPrenom = screen.getByLabelText("Prénom");
    await user.clear(champPrenom);
    await user.type(champPrenom, "Naina");
    const champTel = screen.getByLabelText("Téléphone");
    await user.clear(champTel);
    await user.type(champTel, "+261349998877");

    await user.click(
      screen.getByRole("button", { name: "Enregistrer les modifications" }),
    );

    expect(
      await screen.findByText("Vos informations personnelles ont été mises à jour."),
    ).toBeInTheDocument();
    expect(onProfileUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        nom: "Rabe",
        prenom: "Naina",
        email: professeurLike.email,
        role: professeurLike.role,
      }),
    );
    expect(localStorage.getItem("token")).toBe("jwt-session");
  });

  it("affiche le message d’erreur du serveur quand PATCH /auth/profile échoue et valide le nom vide côté client", async () => {
    const user = userEvent.setup();
    let appelsPatch = 0;
    mockFetch((url, init) => {
      if (url.endsWith("/auth/profile") && (!init?.method || init.method === "GET")) {
        return jsonResponse(profilApi);
      }
      if (url.endsWith("/auth/profile") && init?.method === "PATCH") {
        appelsPatch += 1;
        return jsonResponse(
          { statusCode: 400, message: ["Le nom ne doit pas être vide"] },
          400,
        );
      }
      return jsonResponse({}, 404);
    });

    renderProfil();
    await waitFor(() =>
      expect(screen.getByLabelText("Nom")).toHaveValue("Rakoto"),
    );

    const champNom = screen.getByLabelText("Nom");
    await user.clear(champNom);
    await user.click(
      screen.getByRole("button", { name: "Enregistrer les modifications" }),
    );

    expect(
      await screen.findByText("Le nom ne doit pas être vide."),
    ).toBeInTheDocument();
    expect(appelsPatch).toBe(0);

    await user.type(champNom, "Valide");
    // Simuler un échec serveur sur le champ téléphone
    mockFetch((url, init) => {
      if (url.endsWith("/auth/profile") && init?.method === "PATCH") {
        return jsonResponse(
          { statusCode: 400, message: "Donnée de profil refusée par le serveur" },
          400,
        );
      }
      return jsonResponse(profilApi);
    });
    await user.click(
      screen.getByRole("button", { name: "Enregistrer les modifications" }),
    );
    expect(
      await screen.findByText("Donnée de profil refusée par le serveur"),
    ).toBeInTheDocument();
  });

  it("affiche / masque les champs de mot de passe via le bouton dédié", async () => {
    const user = userEvent.setup();
    renderProfil();

    const actuel = screen.getByLabelText("Mot de passe actuel");
    const nouveau = screen.getByLabelText("Nouveau mot de passe");
    const conf = screen.getByLabelText("Confirmer le nouveau mot de passe");

    expect(actuel).toHaveAttribute("type", "password");
    expect(nouveau).toHaveAttribute("type", "password");
    expect(conf).toHaveAttribute("type", "password");

    await user.click(
      screen.getByRole("button", { name: "Afficher les mots de passe" }),
    );
    expect(actuel).toHaveAttribute("type", "text");
    expect(nouveau).toHaveAttribute("type", "text");

    await user.click(
      screen.getByRole("button", { name: "Masquer les mots de passe" }),
    );
    expect(actuel).toHaveAttribute("type", "password");
  });

  it("valide les règles côté client du changement de mot de passe sans appeler l’API", async () => {
    const user = userEvent.setup();
    let appelsPassword = 0;
    mockFetch((url, init) => {
      if (url.endsWith("/auth/password")) appelsPassword += 1;
      if (url.endsWith("/auth/profile") && (!init?.method || init.method === "GET")) {
        return jsonResponse(profilApi);
      }
      return jsonResponse({}, 200);
    });

    renderProfil();
    const btn = screen.getByRole("button", {
      name: "Modifier le mot de passe",
    });

    // Mot de passe actuel vide
    await user.click(btn);
    expect(
      await screen.findByText("Veuillez saisir votre mot de passe actuel."),
    ).toBeInTheDocument();

    // Nouveau mot de passe trop court
    await user.type(screen.getByLabelText("Mot de passe actuel"), "Ancien123!");
    await user.type(screen.getByLabelText("Nouveau mot de passe"), "123");
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "123",
    );
    await user.click(btn);
    expect(
      await screen.findByText(
        "Le nouveau mot de passe doit contenir au moins 6 caractères.",
      ),
    ).toBeInTheDocument();

    // Confirmation différente
    await user.clear(screen.getByLabelText("Nouveau mot de passe"));
    await user.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "Nouveau456!",
    );
    await user.clear(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
    );
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "Different789!",
    );
    await user.click(btn);
    expect(
      await screen.findByText(
        "La confirmation ne correspond pas au nouveau mot de passe.",
      ),
    ).toBeInTheDocument();

    expect(appelsPassword).toBe(0);
  });

  it("change le mot de passe avec succès, vide les champs et conserve la session", async () => {
    const user = userEvent.setup();
    mockFetch((url, init) => {
      if (url.endsWith("/auth/password") && init?.method === "PATCH") {
        expect(JSON.parse(String(init.body))).toEqual({
          motDePasseActuel: "Ancien123!",
          nouveauMotDePasse: "Nouveau456!",
        });
        return jsonResponse({ message: "Mot de passe modifié avec succès" });
      }
      return jsonResponse(profilApi);
    });

    renderProfil();

    await user.type(
      screen.getByLabelText("Mot de passe actuel"),
      "Ancien123!",
    );
    await user.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "Nouveau456!",
    );
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "Nouveau456!",
    );
    await user.click(
      screen.getByRole("button", { name: "Modifier le mot de passe" }),
    );

    expect(
      await screen.findByText("Votre mot de passe a été modifié avec succès."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Mot de passe actuel")).toHaveValue("");
    expect(screen.getByLabelText("Nouveau mot de passe")).toHaveValue("");
    expect(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
    ).toHaveValue("");
    expect(localStorage.getItem("token")).toBe("jwt-session");
  });

  it("affiche « Le mot de passe actuel est incorrect » (400) et NE déconnecte PAS l’utilisateur", async () => {
    const user = userEvent.setup();
    mockFetch((url, init) => {
      if (url.endsWith("/auth/password") && init?.method === "PATCH") {
        return jsonResponse(
          {
            statusCode: 400,
            message: "Le mot de passe actuel est incorrect",
            error: "Bad Request",
          },
          400,
        );
      }
      return jsonResponse(profilApi);
    });

    renderProfil();

    await user.type(
      screen.getByLabelText("Mot de passe actuel"),
      "MauvaisAncien!",
    );
    await user.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "Nouveau456!",
    );
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "Nouveau456!",
    );
    await user.click(
      screen.getByRole("button", { name: "Modifier le mot de passe" }),
    );

    expect(
      await screen.findByText("Le mot de passe actuel est incorrect"),
    ).toBeInTheDocument();
    expect(localStorage.getItem("token")).toBe("jwt-session");
  });
});

describe("Liens « Mon profil » dans Navbar", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse([])),
    );
  });

  it("rend le badge utilisateur cliquable vers /mon-profil et propose « Mon profil » dans le menu mobile", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Navbar user={professeurLike} onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("link", { name: "Mon profil" }),
    ).toHaveAttribute("href", "/mon-profil");

    await user.click(
      screen.getByRole("button", { name: "Ouvrir le menu" }),
    );
    const liensProfil = await screen.findAllByRole("link", {
      name: "Mon profil",
    });
    expect(liensProfil.some((l) => l.getAttribute("href") === "/mon-profil")).toBe(true);
    expect(liensProfil.length).toBeGreaterThanOrEqual(2);
  });
});
