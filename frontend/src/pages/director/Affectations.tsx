import { FormEvent, useCallback, useEffect, useState } from "react";
import { del, get, post } from "../../services/api";
import { Matiere } from "../../types/structure";
import "./Affectations.css";

interface Professeur {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  role: string;
}

interface Affectation {
  id: string;
  professeurId: string;
  matiereId: string;
  professeur: Professeur;
  matiere: Matiere;
}

export default function Affectations() {
  const [affectations, setAffectations] = useState<Affectation[]>([]);
  const [matieres, setMatieres] = useState<Matiere[]>([]);
  const [professeurs, setProfesseurs] = useState<Professeur[]>([]);
  const [professeurId, setProfesseurId] = useState("");
  const [matiereId, setMatiereId] = useState("");
  const [filterProf, setFilterProf] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    const [aff, mats, users] = await Promise.all([
      get<Affectation[]>("/professeur-matiere"),
      get<Matiere[]>("/matiere"),
      get<Professeur[]>("/utilisateur"),
    ]);
    return { aff, mats, users };
  }, []);

  const applyData = useCallback(
    ({ aff, mats, users }: Awaited<ReturnType<typeof fetchAll>>) => {
      setAffectations(aff);
      setMatieres([...mats].sort((a, b) => a.nom.localeCompare(b.nom)));
      setProfesseurs(
        [...users]
          .filter((u) => u.role === "PROFESSEUR")
          .sort(
            (a, b) =>
              a.nom.localeCompare(b.nom) || a.prenom.localeCompare(b.prenom),
          ),
      );
    },
    [],
  );

  const loadAll = useCallback(async () => {
    try {
      applyData(await fetchAll());
      setError("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les affectations.",
      );
    } finally {
      setLoading(false);
    }
  }, [fetchAll, applyData]);

  useEffect(() => {
    let alive = true;
    fetchAll()
      .then((data) => {
        if (!alive) return;
        applyData(data);
        setError("");
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error
              ? err.message
              : "Impossible de charger les affectations.",
          );
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchAll, applyData]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!professeurId || !matiereId) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await post("/professeur-matiere", { professeurId, matiereId });
      setSuccess("Affectation enregistrée.");
      setMatiereId("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'affectation.");
    } finally {
      setSaving(false);
    }
  };

  const onRemove = async (aff: Affectation) => {
    if (
      !window.confirm(
        `Retirer ${aff.professeur.prenom} ${aff.professeur.nom} de ${aff.matiere.nom} ?`,
      )
    ) {
      return;
    }
    setError("");
    setSuccess("");
    try {
      await del(`/professeur-matiere/${aff.id}`);
      setSuccess("Affectation supprimée.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de la suppression.");
    }
  };

  const filtered = filterProf
    ? affectations.filter((a) => a.professeurId === filterProf)
    : affectations;

  if (loading) {
    return <div className="view-container empty-text">Chargement des affectations...</div>;
  }

  return (
    <div className="view-container affectations-view">
      <div className="affectations-head">
        <div>
          <span className="welcome-kicker">Pédagogie</span>
          <h2>Affectation des professeurs</h2>
          <p>
            Associez chaque professeur aux matières qu'il est autorisé à enseigner.
          </p>
        </div>
        <div className="form-field affectations-filter">
          <label htmlFor="aff-filter-prof">Filtrer par professeur</label>
          <select
            id="aff-filter-prof"
            value={filterProf}
            onChange={(e) => setFilterProf(e.target.value)}
          >
            <option value="">Tous les professeurs</option>
            {professeurs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.prenom} {p.nom}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="alert-message error-banner">{error}</div>}
      {success && <div className="alert-message success-banner">{success}</div>}

      <form onSubmit={onSubmit} className="inline-add-form">
        <div className="form-grid-two">
          <div className="form-field">
            <label htmlFor="aff-prof">Professeur</label>
            <select
              id="aff-prof"
              required
              value={professeurId}
              onChange={(e) => setProfesseurId(e.target.value)}
            >
              <option value="">Choisir un professeur</option>
              {professeurs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.prenom} {p.nom} — {p.email}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="aff-matiere">Matière</label>
            <select
              id="aff-matiere"
              required
              value={matiereId}
              onChange={(e) => setMatiereId(e.target.value)}
            >
              <option value="">Choisir une matière</option>
              {matieres.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nom}{m.code ? ` (${m.code})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="form-action-btn">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Enregistrement..." : "Affecter la matière"}
            </button>
          </div>
        </div>
      </form>

      <div className="subjects-table-wrapper">
        {filtered.length === 0 ? (
          <p className="empty-text">Aucune affectation enregistrée.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Professeur</th>
                <th>Matière</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>
                      {a.professeur.prenom} {a.professeur.nom}
                    </strong>
                  </td>
                  <td>{a.matiere.nom}</td>
                  <td style={{ textAlign: "right" }}>
                    <button
                      type="button"
                      className="btn-icon delete"
                      onClick={() => void onRemove(a)}
                      title="Retirer l'affectation"
                      aria-label={`Retirer ${a.matiere.nom} de ${a.professeur.nom}`}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
