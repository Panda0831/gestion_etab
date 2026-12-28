import { useEffect, useRef } from "react";

const SELECTEUR_FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

interface OptionsDialogA11y {
  open: boolean;
  onClose: () => void;
}

/**
 * Rend une fenêtre modale accessible au clavier et aux technologies d'assistance :
 * - place le focus dans la modale à l'ouverture ;
 * - maintient le focus à l'intérieur avec Tab / Maj+Tab (piège de focus) ;
 * - ferme la modale avec la touche Échap (Escape) ;
 * - restitue le focus à l'élément déclencheur à la fermeture.
 *
 * À utiliser avec role="dialog" et aria-modal="true" sur l'élément référencé.
 */
export function useDialogA11y<T extends HTMLElement = HTMLDivElement>({
  open,
  onClose,
}: OptionsDialogA11y) {
  const dialogRef = useRef<T | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const elementPrecedent =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const conteneur = dialogRef.current;

    const focusables = () =>
      Array.from(
        conteneur?.querySelectorAll<HTMLElement>(SELECTEUR_FOCUSABLE) ?? [],
      ).filter((el) => el.getAttribute("aria-hidden") !== "true" && !el.hasAttribute("hidden"));

    // Focus initial : premier élément interactif, sinon le conteneur lui-même
    if (conteneur) {
      if (!conteneur.hasAttribute("tabindex")) {
        conteneur.setAttribute("tabindex", "-1");
      }
      const cibles = focusables();
      (cibles[0] ?? conteneur).focus();
    }

    const gererTouche = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab" && conteneur) {
        const cibles = focusables();
        if (cibles.length === 0) {
          event.preventDefault();
          conteneur.focus();
          return;
        }

        const premier = cibles[0];
        const dernier = cibles[cibles.length - 1];
        const actif = document.activeElement;

        if (event.shiftKey && (actif === premier || !conteneur.contains(actif))) {
          event.preventDefault();
          dernier.focus();
        } else if (!event.shiftKey && (actif === dernier || !conteneur.contains(actif))) {
          event.preventDefault();
          premier.focus();
        }
      }
    };

    document.addEventListener("keydown", gererTouche, true);

    return () => {
      document.removeEventListener("keydown", gererTouche, true);
      if (elementPrecedent && document.contains(elementPrecedent)) {
        elementPrecedent.focus();
      }
    };
  }, [open]);

  return dialogRef;
}
