import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Login from "./Login";
import { directeur, jsonResponse, mockFetch } from "../test/fixtures";

const navigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigate };
});

const renderLogin = (props?: Partial<Parameters<typeof Login>[0]>) =>
  render(
    <MemoryRouter>
      <Login
        onLoginSuccess={vi.fn()}
        onLogout={vi.fn()}
        currentUser={null}
        {...props}
      />
    </MemoryRouter>,
  );

describe("Login (parcours de connexion)", () => {
  beforeEach(() => {
    navigate.mockReset();
    mockFetch((url) =>
      url.endsWith("/etablissement") ? jsonResponse([]) : jsonResponse({}, 404),
    );
  });

  it("affiche le formulaire et les informations de marque", () => {
    renderLogin();
    expect(screen.getByRole("heading", { name: /Espace de Connexion/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Adresse email")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Mot de passe")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Se connecter" })).toBeEnabled();
  });

  it("permet d'afficher/masquer le mot de passe", async () => {
    const user = userEvent.setup();
    const { container } = renderLogin();
    const input = screen.getByPlaceholderText("Mot de passe");
    const toggle = container.querySelector<HTMLButtonElement>(".input-toggle-password");
    expect(toggle).toBeTruthy();
    await user.click(toggle!);
    expect(input).toHaveAttribute("type", "text");
    await user.click(toggle!);
    expect(input).toHaveAttribute("type", "password");
  });

  it("connecte l'utilisateur, stocke le JWT et notifie le parent", async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    mockFetch((url, init) => {
      if (url.endsWith("/etablissement")) return jsonResponse([{ id: "etab-1", nom: "Lycée Test" }]);
      if (url.endsWith("/auth/login") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({
          email: directeur.email,
          motDePasse: "secret123",
        });
        return jsonResponse({
          accessToken: "jwt-token",
          utilisateur: { ...directeur, etablissementId: "etab-1" },
        }, 201);
      }
      return jsonResponse({}, 404);
    });

    renderLogin({ onLoginSuccess });
    await user.type(screen.getByPlaceholderText("Adresse email"), directeur.email);
    await user.type(screen.getByPlaceholderText("Mot de passe"), "secret123");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledWith("jwt-token"));
    expect(localStorage.getItem("token")).toBe("jwt-token");
    expect(localStorage.getItem("etablissementId")).toBe("etab-1");
    expect(screen.getByText("Connexion réussie !")).toBeInTheDocument();
  });

  it("affiche l'erreur renvoyée par l'API sans stocker de token", async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    mockFetch((url) =>
      url.endsWith("/etablissement")
        ? jsonResponse([])
        : jsonResponse({ message: "Identifiants invalides" }, 401),
    );

    renderLogin({ onLoginSuccess });
    await user.type(screen.getByPlaceholderText("Adresse email"), directeur.email);
    await user.type(screen.getByPlaceholderText("Mot de passe"), "mauvais");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(await screen.findByText("Identifiants invalides")).toBeInTheDocument();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("redirige vers l'inscription depuis le lien « Créer un compte »", async () => {
    const user = userEvent.setup();
    renderLogin();
    await user.click(screen.getByText("Créer un compte"));
    expect(navigate).toHaveBeenCalledWith("/inscription");
  });

  it("affiche le profil connecté et permet de se déconnecter", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    renderLogin({ currentUser: directeur, onLogout });

    expect(screen.getByText("Jean Rakoto")).toBeInTheDocument();
    expect(screen.getByText("DIRECTEUR")).toBeInTheDocument();
    expect(screen.getByText(directeur.email)).toBeInTheDocument();
    expect(screen.getByText("Lycée Test")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Se déconnecter" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("affiche un message français lorsque le réseau est indisponible", async () => {
    const user = userEvent.setup();
    mockFetch((url) => {
      if (url.endsWith("/etablissement")) return jsonResponse([]);
      throw new TypeError("Failed to fetch");
    });

    renderLogin();
    await user.type(screen.getByPlaceholderText("Adresse email"), directeur.email);
    await user.type(screen.getByPlaceholderText("Mot de passe"), "secret123");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(await screen.findByText(/Impossible de contacter le serveur/)).toBeInTheDocument();
    expect(screen.queryByText(/Failed to fetch/i)).not.toBeInTheDocument();
  });

  it("affiche en français la liste des erreurs de validation renvoyées par l'API", async () => {
    const user = userEvent.setup();
    mockFetch((url) =>
      url.endsWith("/etablissement")
        ? jsonResponse([])
        : jsonResponse(
            { message: ["L’adresse email doit être une adresse email valide", "Le mot de passe ne doit pas être vide"], error: "Bad Request", statusCode: 400 },
            400,
          ),
    );

    renderLogin();
    await user.type(screen.getByPlaceholderText("Adresse email"), "invalide@exemple.mg");
    await user.type(screen.getByPlaceholderText("Mot de passe"), "x");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(
      await screen.findByText(/L’adresse email doit être une adresse email valide/),
    ).toBeInTheDocument();
  });
});
