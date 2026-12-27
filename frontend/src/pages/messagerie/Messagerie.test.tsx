import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Messagerie from "./Messagerie";
import { directeur, eleve } from "../../test/fixtures";
import type { DiscussionItem, MessageItem } from "../../types/messagerie";

const getDiscussions = vi.fn();
const getDiscussion = vi.fn();
const getMessages = vi.fn();
const sendMessage = vi.fn();
const createDiscussion = vi.fn();
const deleteDiscussion = vi.fn();
const addDiscussionMembre = vi.fn();
const removeDiscussionMembre = vi.fn();
const getDiscussionMembres = vi.fn();
const get = vi.fn();

vi.mock("../../services/messagerieService", () => ({
  getDiscussions: (...args: unknown[]) => getDiscussions(...args),
  getDiscussion: (...args: unknown[]) => getDiscussion(...args),
  getMessages: (...args: unknown[]) => getMessages(...args),
  sendMessage: (...args: unknown[]) => sendMessage(...args),
  sendMessageWithFile: vi.fn(),
  createDiscussion: (...args: unknown[]) => createDiscussion(...args),
  deleteDiscussion: (...args: unknown[]) => deleteDiscussion(...args),
  addDiscussionMembre: (...args: unknown[]) => addDiscussionMembre(...args),
  removeDiscussionMembre: (...args: unknown[]) => removeDiscussionMembre(...args),
  getDiscussionMembres: (...args: unknown[]) => getDiscussionMembres(...args),
}));
vi.mock("../../services/api", () => ({
  get: (...args: unknown[]) => get(...args),
}));

const handlers = new Map<string, (payload?: any) => void>();
const socket = {
  on: vi.fn((event: string, cb: (payload?: any) => void) => {
    handlers.set(event, cb);
  }),
  emit: vi.fn(),
  removeAllListeners: vi.fn(() => handlers.clear()),
  disconnect: vi.fn(),
};
const connectMessagerieSocket = vi.fn(() => socket);
vi.mock("../../services/socket", () => ({
  connectMessagerieSocket: () => connectMessagerieSocket(),
}));

const message: MessageItem = {
  id: "m-1",
  discussionId: "d-1",
  expediteurId: "u-dir",
  contenu: "Bienvenue dans la classe",
  dateEnvoi: "2026-12-01T09:00:00.000Z",
  expediteur: { id: "u-dir", nom: "Rakoto", prenom: "Jean", role: "DIRECTEUR" },
};
const discussion: DiscussionItem = {
  id: "d-1",
  etablissementId: "etab-1",
  nom: "Terminale A",
  type: "CLASSE",
  referenceId: "classe-1",
  createdAt: "2026-11-01T09:00:00.000Z",
  messages: [message],
  membres: [
    {
      id: "dm-1",
      utilisateurId: "u-dir",
      utilisateur: { id: "u-dir", nom: "Rakoto", prenom: "Jean", role: "DIRECTEUR" },
    },
    {
      id: "dm-2",
      utilisateurId: "u-x",
      utilisateur: { id: "u-x", nom: "Dupont", prenom: "Alice", role: "ELEVE" },
    },
  ],
  _count: { messages: 1, membres: 2 },
};
const clubDiscussion: DiscussionItem = {
  id: "d-2",
  etablissementId: "etab-1",
  nom: "Club Robotique",
  type: "CLUB",
  createdAt: "2026-11-01T09:00:00.000Z",
  _count: { messages: 0, membres: 3 },
};

describe("Messagerie (parcours discussions + temps réel)", () => {
  beforeEach(() => {
    handlers.clear();
    connectMessagerieSocket.mockClear();
    socket.emit.mockClear();
    getDiscussions.mockResolvedValue([discussion, clubDiscussion]);
    getDiscussion.mockImplementation((id: string) =>
      Promise.resolve({ ...(id === "d-1" ? discussion : clubDiscussion), messages: [message] }),
    );
    getMessages.mockImplementation((id: string) =>
      Promise.resolve(id === "d-1" ? [message] : []),
    );
    sendMessage.mockImplementation((_id: string, contenu: string) =>
      Promise.resolve({
        ...message,
        id: `m-${Date.now()}`,
        contenu,
        expediteurId: directeur.id,
      }),
    );
    createDiscussion.mockResolvedValue({ ...discussion, id: "d-3", nom: "Nouvelle discussion" });
    deleteDiscussion.mockResolvedValue(undefined);
    addDiscussionMembre.mockResolvedValue({});
    removeDiscussionMembre.mockResolvedValue({});
    getDiscussionMembres.mockResolvedValue([
      {
        id: "dm-1",
        utilisateurId: "u-dir",
        utilisateur: { id: "u-dir", nom: "Rakoto", prenom: "Jean", role: "DIRECTEUR" },
      },
    ]);
    get.mockImplementation((endpoint: string) =>
      Promise.resolve(
        endpoint === "/classe"
          ? [{ id: "classe-1", nom: "Terminale A", niveau: { id: "n-1", nom: "Terminale" } }]
          : [{ id: "u-x", nom: "Dupont", prenom: "Alice", role: "ELEVE" }],
      ),
    );
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("charge les discussions, sélectionne la première et rejoint son salon temps réel", async () => {
    render(<Messagerie user={directeur} />);

    expect(await screen.findByText("Bienvenue dans la classe")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Terminale A" })).toBeInTheDocument();
    expect(getDiscussions).toHaveBeenCalledTimes(1);
    expect(connectMessagerieSocket).toHaveBeenCalledTimes(1);
    expect(socket.on).toHaveBeenCalledWith("message:created", expect.any(Function));

    act(() => handlers.get("connect")?.());
    await waitFor(() => expect(socket.emit).toHaveBeenCalledWith("join-discussion", "d-1"));
    expect(screen.getByText("En direct")).toBeInTheDocument();
  });

  it("filtre les discussions par type", async () => {
    const user = userEvent.setup();
    render(<Messagerie user={directeur} />);
    await screen.findByText("Terminale A");

    await user.click(screen.getByRole("button", { name: "Club" }));
    const sidebar = document.querySelector(".msg-sidebar") as HTMLElement;
    expect(within(sidebar).getByText("Club Robotique")).toBeInTheDocument();
    expect(within(sidebar).queryByText("Terminale A")).not.toBeInTheDocument();
    expect(within(sidebar).getByText("Club (1)")).toBeInTheDocument();
  });

  it("envoie un message et l'ajoute au fil", async () => {
    const user = userEvent.setup();
    render(<Messagerie user={directeur} />);
    await screen.findByText("Bienvenue dans la classe");

    const champ = screen.getByPlaceholderText("Écrire un message…");
    await user.type(champ, "Réunion demain à 9h");
    await user.click(screen.getByRole("button", { name: "Envoyer" }));

    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith("d-1", "Réunion demain à 9h"),
    );
    expect(await screen.findByText("Réunion demain à 9h")).toBeInTheDocument();
    expect(champ).toHaveValue("");
  });

  it("affiche en direct un message reçu via le socket pour la discussion ouverte", async () => {
    render(<Messagerie user={directeur} />);
    await screen.findByText("Bienvenue dans la classe");

    act(() =>
      handlers.get("message:created")?.({
        id: "m-live",
        discussionId: "d-1",
        expediteurId: "u-x",
        contenu: "Message temps réel",
        dateEnvoi: "2026-12-02T10:00:00.000Z",
        expediteur: { id: "u-x", nom: "Dupont", prenom: "Alice", role: "ELEVE" },
      }),
    );

    expect(await screen.findByText("Message temps réel")).toBeInTheDocument();
    expect(getDiscussions).toHaveBeenCalledTimes(2);
  });

  it("propose la création aux seuls rôles autorisés et uniquement GENERAL / CLASSE", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Messagerie user={eleve} />);
    await screen.findByText("Bienvenue dans la classe");
    expect(screen.queryByRole("button", { name: "+ Nouvelle discussion" })).not.toBeInTheDocument();

    rerender(<Messagerie user={directeur} />);
    await user.click(screen.getByRole("button", { name: "+ Nouvelle discussion" }));
    const options = within(screen.getByLabelText("Type")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Générale", "Classe"]);
    expect(screen.getByText(/créées automatiquement/i)).toBeInTheDocument();
  });

  it("crée une discussion de classe et la sélectionne", async () => {
    const user = userEvent.setup();
    render(<Messagerie user={directeur} />);
    await screen.findByText("Bienvenue dans la classe");

    await user.click(screen.getByRole("button", { name: "+ Nouvelle discussion" }));
    await user.type(screen.getByPlaceholderText("Ex. Classe Terminale A"), "Nouvelle discussion");
    await user.selectOptions(screen.getByLabelText("Type"), "CLASSE");
    await user.selectOptions(screen.getByLabelText("Classe"), "classe-1");
    await user.click(screen.getByRole("button", { name: "Créer" }));

    await waitFor(() =>
      expect(createDiscussion).toHaveBeenCalledWith({
        nom: "Nouvelle discussion",
        type: "CLASSE",
        referenceId: "classe-1",
      }),
    );
    expect(screen.queryByRole("heading", { name: "Créer une discussion" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Nouvelle discussion" })).toBeInTheDocument();
  });

  it("gère les participants et la suppression (réservée direction/secrétariat)", async () => {
    const user = userEvent.setup();
    render(<Messagerie user={directeur} />);
    await screen.findByText("Bienvenue dans la classe");

    await user.click(screen.getByRole("button", { name: /Membres \(2\)/i }));
    const membresPanel = await screen.findByRole("heading", { name: "Participants" });
    expect(within(membresPanel.parentElement as HTMLElement).getByText("Jean Rakoto")).toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox"), "u-x");
    await user.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(addDiscussionMembre).toHaveBeenCalledWith("d-1", "u-x");

    await user.click(screen.getByRole("button", { name: "Retirer" }));
    expect(removeDiscussionMembre).toHaveBeenCalledWith("d-1", "u-dir");

    await user.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(deleteDiscussion).toHaveBeenCalledWith("d-1");
  });

  it("signale l'absence de token pour le temps réel sans bloquer l'affichage", async () => {
    connectMessagerieSocket.mockImplementation(() => {
      throw new Error("Authentification requise pour le temps réel.");
    });
    render(<Messagerie user={eleve} />);
    expect(await screen.findByText("Authentification requise pour le temps réel.")).toBeInTheDocument();
    expect(screen.getByText("Hors ligne")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Nouvelle discussion" })).not.toBeInTheDocument();
  });
});
