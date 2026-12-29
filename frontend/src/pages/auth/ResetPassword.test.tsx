import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import MotDePasseOublie from "./MotDePasseOublie";
import ReinitialiserMotDePasse from "./ReinitialiserMotDePasse";
import Login from "../../components/Login";
import { jsonResponse, mockFetch } from "../../test/fixtures";

const MESSAGE_GENERIQUE =
  "Si un compte actif correspond à cette adresse, les instructions de réinitialisation ont été envoyées.";

describe("MotDePasseOublie (/mot-de-passe-oublie)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("affiche le formulaire, le lien de retour et valide l’email vide côté client", async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({}, 500));
    const fetchMock = vi.mocked(fetch);

    render(
      <MemoryRouter>
        <MotDePasseOublie />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Mot de passe oublié ?" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Adresse email")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Retour à la connexion/ }),
    ).toHaveAttribute("href", "/");

    await user.click(
      screen.getByRole("button", {
        name: "Envoyer le lien de réinitialisation",
      }),
    );

    expect(
      await screen.findByText("Veuillez saisir votre adresse email."),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("envoie un POST public (sans Bearer) et affiche le message générique + le lien dev éventuel", async () => {
    const user = userEvent.setup();
    const lienDev =
      "http://localhost:5173/reinitialisation-mot-de-passe?token=jeton-abc";

    mockFetch((url, init) => {
      if (url.endsWith("/auth/mot-de-passe-oublie") && init?.method === "POST") {
        return jsonResponse({
          message: MESSAGE_GENERIQUE,
          lienReinitialisation: lienDev,
        });
      }
      return jsonResponse({}, 404);
    });
    const fetchMock = vi.mocked(fetch);

    render(
      <MemoryRouter>
        <MotDePasseOublie />
      </MemoryRouter>,
    );

    await user.type(
      screen.getByLabelText("Adresse email"),
      "jean@ecole.mg",
    );
    await user.click(
      screen.getByRole("button", {
        name: "Envoyer le lien de réinitialisation",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      MESSAGE_GENERIQUE,
    );
    expect(screen.getByTestId("lien-dev-box")).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: "Ouvrir le lien de réinitialisation",
      }),
    ).toHaveAttribute("href", lienDev);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/auth/mot-de-passe-oublie");
    expect(JSON.parse(String(init.body))).toEqual({
      email: "jean@ecole.mg",
    });
    const headers = init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBeUndefined();
    expect(
      screen.queryByLabelText("Adresse email"),
    ).not.toBeInTheDocument();
  });

  it("affiche l’erreur serveur (ex. 429) en role=alert sans effacer un token existant", async () => {
    const user = userEvent.setup();
    localStorage.setItem("token", "session-existante");

    mockFetch(() =>
      jsonResponse(
        {
          statusCode: 429,
          message: "Trop de requêtes, veuillez réessayer plus tard",
          error: "Too Many Requests",
        },
        429,
      ),
    );

    render(
      <MemoryRouter>
        <MotDePasseOublie />
      </MemoryRouter>,
    );

    await user.type(
      screen.getByLabelText("Adresse email"),
      "jean@ecole.mg",
    );
    await user.click(
      screen.getByRole("button", {
        name: "Envoyer le lien de réinitialisation",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Trop de requêtes, veuillez réessayer plus tard",
    );
    expect(localStorage.getItem("token")).toBe("session-existante");
  });
});

describe("ReinitialiserMotDePasse (/reinitialisation-mot-de-passe)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const renderAvecToken = (query: string) =>
    render(
      <MemoryRouter initialEntries={[`/reinitialisation-mot-de-passe${query}`]}>
        <ReinitialiserMotDePasse />
      </MemoryRouter>,
    );

  it("affiche une alerte et un lien de nouvelle demande quand le jeton est absent", () => {
    renderAvecToken("");

    expect(screen.getByRole("alert")).toHaveTextContent(
      /aucun jeton fourni/i,
    );
    expect(
      screen.queryByLabelText("Nouveau mot de passe"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Demander un nouveau lien" }),
    ).toHaveAttribute("href", "/mot-de-passe-oublie");
  });

  it("valide côté client la longueur et la confirmation sans appeler l’API, et affiche/masque le mot de passe", async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({}, 500));
    const fetchMock = vi.mocked(fetch);
    renderAvecToken("?token=jeton-valide-123");

    const btnSubmit = screen.getByRole("button", {
      name: "Réinitialiser mon mot de passe",
    });

    // Longueur insuffisante
    await user.type(screen.getByLabelText("Nouveau mot de passe"), "123");
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "123",
    );
    await user.click(btnSubmit);
    expect(
      await screen.findByText(
        "Le nouveau mot de passe doit contenir au moins 6 caractères.",
      ),
    ).toBeInTheDocument();

    // Confirmation différente
    await user.clear(screen.getByLabelText("Nouveau mot de passe"));
    await user.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "Nouveau123!",
    );
    await user.clear(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
    );
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "Autre123!",
    );
    await user.click(btnSubmit);
    expect(
      await screen.findByText(
        "La confirmation ne correspond pas au nouveau mot de passe.",
      ),
    ).toBeInTheDocument();

    expect(fetchMock).not.toHaveBeenCalled();

    // Toggle afficher/masquer
    const champ = screen.getByLabelText("Nouveau mot de passe");
    expect(champ).toHaveAttribute("type", "password");
    await user.click(
      screen.getByRole("button", { name: "Afficher le mot de passe" }),
    );
    expect(champ).toHaveAttribute("type", "text");
  });

  it("réinitialise avec succès via POST public et propose le lien de connexion", async () => {
    const user = userEvent.setup();
    mockFetch((url, init) => {
      if (
        url.endsWith("/auth/reinitialiser-mot-de-passe") &&
        init?.method === "POST"
      ) {
        expect(JSON.parse(String(init.body))).toEqual({
          token: "jeton-reel-xyz",
          nouveauMotDePasse: "Nouveau123!",
        });
        return jsonResponse({
          message: "Mot de passe réinitialisé avec succès",
        });
      }
      return jsonResponse({}, 404);
    });
    const fetchMock = vi.mocked(fetch);

    renderAvecToken("?token=jeton-reel-xyz");

    await user.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "Nouveau123!",
    );
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "Nouveau123!",
    );
    await user.click(
      screen.getByRole("button", {
        name: "Réinitialiser mon mot de passe",
      }),
    );

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Mot de passe réinitialisé avec succès",
      ),
    );
    expect(
      screen.getByRole("link", { name: "Se connecter" }),
    ).toHaveAttribute("href", "/");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["Authorization"]).toBeUndefined();
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("affiche le message 400 du serveur (lien expiré ou déjà utilisé) et propose un nouveau lien", async () => {
    const user = userEvent.setup();
    mockFetch(() =>
      jsonResponse(
        {
          statusCode: 400,
          message:
            "Ce lien de réinitialisation a déjà été utilisé ou n’est plus valide",
          error: "Bad Request",
        },
        400,
      ),
    );

    renderAvecToken("?token=jeton-deja-utilise");

    await user.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "Nouveau123!",
    );
    await user.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "Nouveau123!",
    );
    await user.click(
      screen.getByRole("button", {
        name: "Réinitialiser mon mot de passe",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ce lien de réinitialisation a déjà été utilisé ou n’est plus valide",
    );
    expect(
      screen.getAllByRole("link", { name: "Demander un nouveau lien" })[0],
    ).toHaveAttribute("href", "/mot-de-passe-oublie");
  });
});

describe("Login — lien « Mot de passe oublié ? »", () => {
  it("pointe vers /mot-de-passe-oublie (plus vers #forgot)", () => {
    mockFetch((url) =>
      url.endsWith("/etablissement") ? jsonResponse([]) : jsonResponse({}),
    );

    render(
      <MemoryRouter>
        <Login
          onLoginSuccess={vi.fn()}
          onLogout={vi.fn()}
          currentUser={null}
        />
      </MemoryRouter>,
    );

    const lien = screen.getByRole("link", {
      name: "Mot de passe oublié ?",
    });
    expect(lien).toHaveAttribute("href", "/mot-de-passe-oublie");
  });
});
