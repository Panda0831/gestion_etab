import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CoursEleve from "../pages/cours/CoursEleve";
import Navbar from "../components/NavBar";
import Combobox from "../components/ComboBox";
import FilePicker from "../components/FilePicker";
import { eleve } from "./fixtures";
import { getEleveByUserId } from "../services/eleveService";
import { getCoursByClasse } from "../services/pedagogieService";
import { getCommunications } from "../services/communicationService";

vi.mock("../services/eleveService", () => ({
  getEleveByUserId: vi.fn(),
}));

vi.mock("../services/pedagogieService", () => ({
  getCoursByClasse: vi.fn(),
}));

vi.mock("../services/communicationService", () => ({
  getCommunications: vi.fn().mockResolvedValue([]),
}));

describe("Accessibilité — modale de détail d’un cours (CoursEleve)", () => {
  const coursExemple = {
    id: "c1",
    titre: "Les fractions décimales",
    contenu: "Une fraction décimale a pour dénominateur 10, 100 ou 1000.",
    type: "COURS",
    datePublication: "2026-12-01T08:00:00.000Z",
    matiere: { id: "m1", nom: "Mathématiques" },
    professeur: { nom: "Rabe", prenom: "Paul" },
    medias: [],
  };

  beforeEach(() => {
    vi.mocked(getEleveByUserId).mockResolvedValue({
      id: "el-1",
      utilisateurId: eleve.id,
      classeId: "cl-1",
      classe: { id: "cl-1", nom: "6ème A", anneeScolaire: "2026-2027" } as never,
    });
    vi.mocked(getCoursByClasse).mockResolvedValue([coursExemple as never]);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("ouvre un role=dialog accessible, place et piège le focus, ferme à Échap et restitue le focus", async () => {
    const user = userEvent.setup();
    render(<CoursEleve user={eleve} />);

    const carte = await screen.findByRole("button", { name: /Les fractions décimales/i });
    carte.focus();
    await user.click(carte);

    const dialog = await screen.findByRole("dialog", { name: "Les fractions décimales" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    // Le focus reste à l'intérieur de la modale lors de la navigation Tab et Maj+Tab
    await user.keyboard("{Tab}");
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Fermeture au clavier avec Échap
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(carte).toHaveFocus());
  });
});

describe("Accessibilité — barre de navigation (Navbar)", () => {
  beforeEach(() => {
    vi.mocked(getCommunications).mockResolvedValue([]);
  });

  it("expose aria-expanded sur le bouton du menu, ouvre au clic, ferme à Échap et rend le focus", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <Navbar user={eleve} onLogout={vi.fn()} />
      </MemoryRouter>,
    );

    const burger = screen.getByRole("button", { name: "Ouvrir le menu" });
    expect(burger).toHaveAttribute("aria-expanded", "false");
    expect(burger).toHaveAttribute("aria-controls", "menu-mobile-principal");

    await user.click(burger);
    const menu = await screen.findByRole("dialog", { name: "Menu de navigation" });
    expect(burger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Menu de navigation" })).not.toBeInTheDocument());
    await waitFor(() => expect(burger).toHaveFocus());
    expect(container.querySelector(".scroll-nav-mobile-overlay")).toBeNull();
  });

  it("donne un nom accessible au bouton de déconnexion par icône", () => {
    render(
      <MemoryRouter>
        <Navbar user={eleve} onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Se déconnecter" })).toBeInTheDocument();
  });
});

describe("Accessibilité — Combobox et FilePicker au clavier", () => {
  it("Combobox associe son label, expose les attributs ARIA et se pilote au clavier", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const options = [
      { id: "m1", nom: "Mathématiques" },
      { id: "m2", nom: "Physique" },
    ];

    render(
      <Combobox
        label="Matière"
        placeholder="Choisir une matière"
        options={options}
        value={null}
        onChange={onChange}
        getKey={(o) => o.id}
        getLabel={(o) => o.nom}
      />,
    );

    const input = screen.getByLabelText("Matière");
    expect(input).toHaveAttribute("role", "combobox");
    expect(input).toHaveAttribute("aria-expanded", "false");

    input.focus();
    await user.keyboard("{ArrowDown}");
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(input.getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);

    await user.keyboard("{ArrowDown}");
    expect(input.getAttribute("aria-activedescendant")).toContain("opt-1");

    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith(options[1]);
    expect(input).toHaveAttribute("aria-expanded", "false");

    input.focus();
    await user.keyboard("{ArrowDown}");
    expect(input).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(input).toHaveAttribute("aria-expanded", "false");
  });

  it("FilePicker est activable au clavier (Entrée et Espace) et lie son label", async () => {
    const user = userEvent.setup();
    const clickSpy = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      render(<FilePicker files={[]} onChange={vi.fn()} />);

      expect(screen.getByText("Fichiers (facultatif)")).toBeInTheDocument();
      const zone = screen.getByRole("button", { name: "Ajouter des fichiers joints" });
      expect(zone).toHaveAttribute("tabindex", "0");
      expect(zone.getAttribute("aria-describedby")).toBeTruthy();

      zone.focus();
      await user.keyboard("{Enter}");
      expect(clickSpy).toHaveBeenCalledTimes(1);

      await user.keyboard(" ");
      expect(clickSpy).toHaveBeenCalledTimes(2);
    } finally {
      clickSpy.mockRestore();
    }
  });
});

describe("Accessibilité — contrastes CSS et focus visible", () => {
  const parcourirCss = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) return parcourirCss(p);
      return entry.name.endsWith(".css") ? [p] : [];
    });

  it("n'utilise plus le gris trop clair #94a3b8 (ratio 2,56:1) pour les textes", () => {
    const fichiers = parcourirCss("src");
    expect(fichiers.length).toBeGreaterThan(5);
    for (const f of fichiers) {
      expect(readFileSync(f, "utf-8")).not.toMatch(/color:\s*#94a3b8/i);
    }
  });

  it("définit un indicateur :focus-visible global et le respect de prefers-reduced-motion", () => {
    const css = readFileSync("src/index.css", "utf-8");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("prefers-reduced-motion");
  });
});
