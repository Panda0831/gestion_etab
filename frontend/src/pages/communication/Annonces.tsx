import { useCallback, useEffect, useMemo, useState } from "react";
import { User } from "../../types/auth";
import {
  Communication,
  CreateCommunicationPayload,
  Destinataire,
  SOUS_TYPES_COMMUNICATION,
  SOUS_TYPE_LABELS,
  SousTypeCommunication,
  TypeCommunication,
} from "../../types/communication";
import {
  createCommunication,
  deleteCommunication,
  getCommunications,
  getDestinataires,
  markNotificationRead,
} from "../../services/communicationService";
import "./Annonces.css";

type Onglet = "annonces" | "notifications";

interface AnnoncesProps {
  user: User;
}

const formInitial = {
  type: "ANNONCE" as TypeCommunication,
  sousType: "GENERALE" as SousTypeCommunication,
  titre: "",
  contenu: "",
  visiblePublic: true,
  destinataireId: "",
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const auteurNom = (item: Communication) =>
  item.auteur
    ? `${item.auteur.prenom} ${item.auteur.nom}`.trim()
    : "Administration";

const notifyChange = () =>
  window.dispatchEvent(new Event("communication-updated"));

export default function Annonces({ user }: AnnoncesProps) {
  const peutPublier = user.role === "DIRECTEUR" || user.role === "SECRETAIRE";

  const [onglet, setOnglet] = useState<Onglet>("annonces");
  const [items, setItems] = useState<Communication[]>([]);
  const [destinataires, setDestinataires] = useState<Destinataire[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(formInitial);
  const [saving, setSaving] = useState(false);
  const [formMessage, setFormMessage] = useState<{
    ok: boolean;
    texte: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await getCommunications();
      setItems(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les annonces et notifications.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const refresh = () => load();
    window.addEventListener("communication-updated", refresh);
    return () => window.removeEventListener("communication-updated", refresh);
  }, [load]);

  useEffect(() => {
    if (!peutPublier) return;
    let cancelled = false;
    getDestinataires()
      .then((list) => !cancelled && setDestinataires(list))
      .catch(() => !cancelled && setDestinataires([]));
    return () => {
      cancelled = true;
    };
  }, [peutPublier]);

  const annonces = useMemo(
    () => items.filter((item) => item.type === "ANNONCE"),
    [items],
  );
  const notifications = useMemo(
    () => items.filter((item) => item.type === "NOTIFICATION"),
    [items],
  );
  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.lu).length,
    [notifications],
  );
  const displayed = onglet === "annonces" ? annonces : notifications;

  const updateForm = <K extends keyof typeof formInitial>(
    key: K,
    value: (typeof formInitial)[K],
  ) => setForm((prev) => ({ ...prev, [key]: value }));

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMessage(null);
    if (form.type === "NOTIFICATION" && !form.destinataireId) {
      setFormMessage({
        ok: false,
        texte: "Choisissez un destinataire pour la notification.",
      });
      return;
    }
    setSaving(true);
    try {
      const payload: CreateCommunicationPayload = {
        type: form.type,
        sousType: form.sousType,
        titre: form.titre.trim(),
        contenu: form.contenu.trim() || undefined,
        ...(form.type === "ANNONCE"
          ? { visiblePublic: form.visiblePublic }
          : { destinataireId: form.destinataireId }),
      };
      await createCommunication(payload);
      setForm({
        ...formInitial,
        type: form.type,
        sousType: form.sousType,
      });
      setFormMessage({
        ok: true,
        texte:
          form.type === "ANNONCE"
            ? "Annonce publiée avec succès."
            : "Notification envoyée avec succès.",
      });
      await load();
      notifyChange();
    } catch (err) {
      setFormMessage({
        ok: false,
        texte:
          err instanceof Error ? err.message : "Impossible de publier le message.",
      });
    } finally {
      setSaving(false);
    }
  };

  const marquerLu = async (id: string) => {
    setBusyId(id);
    try {
      await markNotificationRead(id);
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, lu: true } : item)),
      );
      notifyChange();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de marquer comme lu.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const supprimer = async (id: string) => {
    if (!window.confirm("Supprimer cette communication ?")) return;
    setBusyId(id);
    try {
      await deleteCommunication(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      notifyChange();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de supprimer l'élément.",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="ann-page">
      <header className="ann-header">
        <div>
          <p className="ann-eyebrow">Communication</p>
          <h1 className="ann-title">Annonces &amp; notifications</h1>
          <p className="ann-subtitle">
            Recevez les informations de l&apos;établissement et vos messages
            privés, isolés par établissement.
          </p>
        </div>
      </header>

      {peutPublier && (
        <section className="ann-publish">
          <h2>Publier une communication</h2>
          <form onSubmit={soumettre} className="ann-form">
            <div className="ann-form-row">
              <label className="ann-field">
                <span>Type</span>
                <select
                  value={form.type}
                  onChange={(e) =>
                    updateForm("type", e.target.value as TypeCommunication)
                  }
                >
                  <option value="ANNONCE">Annonce publique</option>
                  <option value="NOTIFICATION">Notification privée</option>
                </select>
              </label>
              <label className="ann-field">
                <span>Catégorie</span>
                <select
                  value={form.sousType}
                  onChange={(e) =>
                    updateForm(
                      "sousType",
                      e.target.value as SousTypeCommunication,
                    )
                  }
                >
                  {SOUS_TYPES_COMMUNICATION.map((sousType) => (
                    <option key={sousType} value={sousType}>
                      {SOUS_TYPE_LABELS[sousType]}
                    </option>
                  ))}
                </select>
              </label>
              {form.type === "NOTIFICATION" ? (
                <label className="ann-field">
                  <span>Destinataire</span>
                  <select
                    required
                    value={form.destinataireId}
                    onChange={(e) => updateForm("destinataireId", e.target.value)}
                  >
                    <option value="">Choisir un utilisateur…</option>
                    {destinataires.map((dest) => (
                      <option key={dest.id} value={dest.id}>
                        {dest.prenom} {dest.nom} · {dest.role}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="ann-check">
                  <input
                    type="checkbox"
                    checked={form.visiblePublic}
                    onChange={(e) =>
                      updateForm("visiblePublic", e.target.checked)
                    }
                  />
                  <span>Visible par tous les membres</span>
                </label>
              )}
            </div>

            <label className="ann-field">
              <span>Titre</span>
              <input
                required
                maxLength={255}
                placeholder="Objet de l'annonce ou de la notification"
                value={form.titre}
                onChange={(e) => updateForm("titre", e.target.value)}
              />
            </label>

            <label className="ann-field">
              <span>Contenu</span>
              <textarea
                rows={3}
                maxLength={5000}
                placeholder="Détails du message…"
                value={form.contenu}
                onChange={(e) => updateForm("contenu", e.target.value)}
              />
            </label>

            <div className="ann-form-footer">
              <button type="submit" className="ann-btn ann-btn--primary" disabled={saving}>
                {saving
                  ? "Envoi…"
                  : form.type === "ANNONCE"
                    ? "Publier l'annonce"
                    : "Envoyer la notification"}
              </button>
              {formMessage && (
                <span
                  className={`ann-form-msg ${formMessage.ok ? "ann-form-msg--ok" : "ann-form-msg--error"}`}
                >
                  {formMessage.texte}
                </span>
              )}
            </div>
          </form>
        </section>
      )}

      <div className="ann-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={onglet === "annonces"}
          className={`ann-tab ${onglet === "annonces" ? "active" : ""}`}
          onClick={() => setOnglet("annonces")}
        >
          Annonces <span className="ann-tab-count">{annonces.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={onglet === "notifications"}
          className={`ann-tab ${onglet === "notifications" ? "active" : ""}`}
          onClick={() => setOnglet("notifications")}
        >
          Notifications <span className="ann-tab-count">{notifications.length}</span>
          {unreadCount > 0 && (
            <span className="ann-unread-pill">{unreadCount} non lue(s)</span>
          )}
        </button>
      </div>

      {error && <div className="ann-alert ann-alert--error">{error}</div>}

      {loading ? (
        <p className="ann-empty">Chargement…</p>
      ) : displayed.length === 0 ? (
        <p className="ann-empty">
          {onglet === "annonces"
            ? "Aucune annonce publiée pour le moment."
            : "Aucune notification reçue pour le moment."}
        </p>
      ) : (
        <div className="ann-list">
          {displayed.map((item) => (
            <article
              key={item.id}
              className={`ann-card ${!item.lu && item.type === "NOTIFICATION" ? "ann-card--unread" : ""}`}
            >
              <div className="ann-card-top">
                <div className="ann-card-badges">
                  <span
                    className={`ann-badge ${item.type === "ANNONCE" ? "ann-badge--annonce" : "ann-badge--notif"}`}
                  >
                    {item.type === "ANNONCE" ? "Annonce" : "Notification"}
                  </span>
                  <span className="ann-category">
                    {SOUS_TYPE_LABELS[item.sousType] ?? item.sousType}
                  </span>
                  {!item.lu && item.type === "NOTIFICATION" && (
                    <span className="ann-new-dot" title="Non lue" />
                  )}
                </div>
                <time className="ann-date">{formatDate(item.datePublication)}</time>
              </div>

              <h3 className="ann-card-title">{item.titre}</h3>
              {item.contenu && <p className="ann-card-content">{item.contenu}</p>}

              <div className="ann-card-footer">
                <span className="ann-meta">
                  Par {auteurNom(item)}
                  {item.destinataire &&
                    ` · Pour ${item.destinataire.prenom} ${item.destinataire.nom}`}
                  {item.type === "ANNONCE" &&
                    (item.visiblePublic ? " · Publique" : " · Restreinte")}
                </span>
                <div className="ann-actions">
                  {item.type === "NOTIFICATION" &&
                    !item.lu &&
                    item.destinataireId === user.id && (
                      <button
                        type="button"
                        className="ann-btn ann-btn--ghost"
                        disabled={busyId === item.id}
                        onClick={() => marquerLu(item.id)}
                      >
                        Marquer comme lu
                      </button>
                    )}
                  {peutPublier && (
                    <button
                      type="button"
                      className="ann-btn ann-btn--danger"
                      disabled={busyId === item.id}
                      onClick={() => supprimer(item.id)}
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
