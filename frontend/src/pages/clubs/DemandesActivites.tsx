import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { del, get, patch, post } from "../../services/api";
import "./DemandesActivites.css";

type Activite = {
  id: string;
  titre: string;
  description?: string;
  dateActivite: string;
  lieu?: string;
};

const FORM_VIDE = { titre: "", description: "", dateActivite: "", lieu: "" };

export default function DemandesActivites() {
  const { id } = useParams<{ id: string }>(); // id du club
  const [activites, setActivites] = useState<Activite[]>([]);
  const [formOuvert, setFormOuvert] = useState(false);
  const [editionId, setEditionId] = useState<string | null>(null);
  const [form, setForm] = useState(FORM_VIDE);
  const [envoi, setEnvoi] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setError(null);
    try {
      const liste = await get<Activite[]>(`/activite?clubEvenementId=${id}`);
      setActivites(
        [...liste].sort(
          (a, b) =>
            new Date(a.dateActivite).getTime() -
            new Date(b.dateActivite).getTime(),
        ),
      );
    } catch (err) {
      setError((err as Error).message || "Impossible de charger les activités.");
    }
  }, [id]);

  useEffect(() => {
    charger();
  }, [charger]);

  const agenda = useMemo(() => activites, [activites]);

  const changer = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const ouvrirCreation = () => {
    setEditionId(null);
    setForm(FORM_VIDE);
    setError(null);
    setSucces(null);
    setFormOuvert((o) => !o);
  };

  const ouvrirEdition = (activite: Activite) => {
    const date = new Date(activite.dateActivite);
    const locale = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setEditionId(activite.id);
    setForm({
      titre: activite.titre,
      description: activite.description ?? "",
      dateActivite: locale,
      lieu: activite.lieu ?? "",
    });
    setError(null);
    setSucces(null);
    setFormOuvert(true);
  };

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSucces(null);
    setEnvoi(true);
    try {
      const payload = {
        titre: form.titre.trim(),
        description: form.description.trim() || undefined,
        dateActivite: new Date(form.dateActivite).toISOString(),
        lieu: form.lieu.trim() || undefined,
      };
      if (editionId) {
        await patch(`/activite/${editionId}`, payload);
        setSucces("Activité mise à jour.");
      } else {
        await post("/activite", { ...payload, clubEvenementId: id });
        setSucces("Activité programmée.");
      }
      setForm(FORM_VIDE);
      setEditionId(null);
      setFormOuvert(false);
      await charger();
    } catch (err) {
      setError((err as Error).message || "Impossible d'enregistrer l'activité.");
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async (activite: Activite) => {
    if (!window.confirm(`Supprimer l'activité « ${activite.titre} » ?`)) return;
    setBusyId(activite.id);
    setError(null);
    setSucces(null);
    try {
      await del(`/activite/${activite.id}`);
      setSucces("Activité supprimée.");
      await charger();
    } catch (err) {
      setError((err as Error).message || "Impossible de supprimer l'activité.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="da-page">
      {/* ---------- Lien retour ---------- */}
      <Link to={`/club/bureau/${id}`} className="da-back">
        ← Retour à l'Espace Bureau
      </Link>

      {/* ---------- En-tête ---------- */}
      <header className="da-header">
        <div>
          <h1 className="da-title">Agenda du club</h1>
          <p className="da-subtitle">
            {agenda.length > 0
              ? `${agenda.length} activité${agenda.length > 1 ? "s" : ""} programmée${agenda.length > 1 ? "s" : ""}`
              : "Aucune activité programmée"}
          </p>
        </div>

        <button
          type="button"
          onClick={ouvrirCreation}
          className="da-btn da-btn--primary"
        >
          {formOuvert && !editionId ? "Annuler" : "+ Créer une activité"}
        </button>
      </header>

      {error && (
        <div className="da-alert da-alert--error" role="alert">
          {error}
        </div>
      )}
      {succes && (
        <div className="da-alert da-alert--success" role="status">
          {succes}
        </div>
      )}

      {/* ---------- Formulaire création / édition ---------- */}
      {formOuvert && (
        <form onSubmit={soumettre} className="da-form">
          <h2 className="da-form-title">
            {editionId ? "Modifier l'activité" : "Nouvelle activité"}
          </h2>

          <div className="da-field">
            <label className="da-label" htmlFor="da-titre">
              Titre *
            </label>
            <input
              id="da-titre"
              name="titre"
              value={form.titre}
              onChange={changer}
              placeholder="Ex. Réunion hebdomadaire"
              maxLength={255}
              required
              className="da-input"
            />
          </div>

          <div className="da-field">
            <label className="da-label" htmlFor="da-description">
              Description
            </label>
            <textarea
              id="da-description"
              name="description"
              value={form.description}
              onChange={changer}
              placeholder="Détails de l'activité (optionnel)"
              rows={3}
              className="da-textarea"
            />
          </div>

          <div className="da-field">
            <label className="da-label" htmlFor="da-date">
              Date et heure *
            </label>
            <input
              id="da-date"
              type="datetime-local"
              name="dateActivite"
              value={form.dateActivite}
              onChange={changer}
              required
              className="da-input"
            />
          </div>

          <div className="da-field">
            <label className="da-label" htmlFor="da-lieu">
              Lieu
            </label>
            <input
              id="da-lieu"
              name="lieu"
              value={form.lieu}
              onChange={changer}
              placeholder="Ex. Salle B12"
              maxLength={255}
              className="da-input"
            />
          </div>

          <div className="da-form-actions">
            <button
              type="button"
              onClick={() => {
                setFormOuvert(false);
                setEditionId(null);
              }}
              className="da-btn da-btn--ghost"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={envoi}
              className="da-btn da-btn--success"
            >
              {envoi
                ? "Enregistrement…"
                : editionId
                  ? "Enregistrer"
                  : "Créer l'activité"}
            </button>
          </div>
        </form>
      )}

      {/* ---------- Agenda chronologique ---------- */}
      {agenda.length === 0 ? (
        <div className="da-empty">
          Aucune activité pour ce club. Créez-en une pour commencer.
        </div>
      ) : (
        <ul className="da-list">
          {agenda.map((a, index) => (
            <li
              key={a.id}
              className="da-card"
              style={{ animationDelay: `${index * 0.04}s` }}
            >
              <div className="da-card-head">
                <h3 className="da-card-title">{a.titre}</h3>
                <div className="da-card-actions">
                  <button
                    type="button"
                    className="da-btn da-btn--ghost da-btn--sm"
                    disabled={busyId !== null}
                    onClick={() => ouvrirEdition(a)}
                  >
                    Modifier
                  </button>
                  <button
                    type="button"
                    className="da-btn da-btn--danger da-btn--sm"
                    disabled={busyId !== null}
                    onClick={() => supprimer(a)}
                  >
                    Supprimer
                  </button>
                </div>
              </div>

              {a.description && (
                <p className="da-card-desc">{a.description}</p>
              )}

              <div className="da-card-meta">
                <span className="da-meta-pill da-meta-pill--date">
                  🗓 {new Date(a.dateActivite).toLocaleString("fr-FR", {
                    dateStyle: "long",
                    timeStyle: "short",
                  })}
                </span>

                {a.lieu && (
                  <span className="da-meta-pill">📍 {a.lieu}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
