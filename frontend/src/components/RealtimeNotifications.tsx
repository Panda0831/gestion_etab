import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { User } from "../types/auth";
import { connectMessagerieSocket } from "../services/socket";
import "./RealtimeNotifications.css";

interface PushPayload {
  id: string;
  type: "MESSAGE" | "ANNONCE" | "NOTIFICATION";
  titre: string;
  contenu: string;
  lien: string;
}

const DUREE_TOAST_MS = 6000;

export default function RealtimeNotifications({ user }: { user: User | null }) {
  const location = useLocation();
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;
  const [toast, setToast] = useState<PushPayload | null>(null);
  const [permission, setPermission] = useState<string>(() =>
    typeof Notification !== "undefined" ? Notification.permission : "unsupported",
  );
  const [promptVisible, setPromptVisible] = useState(
    () =>
      typeof Notification !== "undefined" &&
      Notification.permission === "default" &&
      localStorage.getItem("push-prompt-dismissed") !== "1",
  );

  const activerNotifications = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        localStorage.setItem("push-prompt-dismissed", "1");
        setPromptVisible(false);
      }
    } catch {
      localStorage.setItem("push-prompt-dismissed", "1");
      setPromptVisible(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let socket: ReturnType<typeof connectMessagerieSocket>;
    try {
      socket = connectMessagerieSocket();
    } catch {
      return;
    }

    socket.on("notification:new", (payload: PushPayload) => {
      window.dispatchEvent(new Event("communication-updated"));

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification(payload.titre, {
            body: payload.contenu,
            tag: `${payload.type}-${payload.id}`,
          });
        } catch {
          // Certains navigateurs bloquent Notification hors contexte sécurisé.
        }
      }

      // Pas de toast redondant quand on est déjà sur l'écran concerné.
      if (payload.lien === pathnameRef.current) return;
      setToast(payload);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [user]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), DUREE_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!user) return null;

  return (
    <>
      {promptVisible && permission === "default" && (
        <div className="rtn-prompt">
          <span>Recevoir les alertes de nouveaux messages et annonces ?</span>
          <button type="button" className="rtn-btn" onClick={activerNotifications}>
            Activer
          </button>
          <button
            type="button"
            className="rtn-close"
            aria-label="Ignorer"
            onClick={() => {
              localStorage.setItem("push-prompt-dismissed", "1");
              setPromptVisible(false);
            }}
          >
            ×
          </button>
        </div>
      )}

      {toast && (
        <div className="rtn-toast" role="status">
          <div className="rtn-toast-body">
            <strong>{toast.titre}</strong>
            <span>{toast.contenu}</span>
            <Link
              to={toast.lien}
              className="rtn-link"
              onClick={() => setToast(null)}
            >
              Ouvrir →
            </Link>
          </div>
          <button
            type="button"
            className="rtn-close"
            aria-label="Fermer"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
