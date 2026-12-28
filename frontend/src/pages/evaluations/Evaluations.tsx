import { useCallback, useEffect, useMemo, useState } from "react";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { User } from "../../types/auth";
import { Classe, Matiere } from "../../types/structure";
import {
  CreateEvaluationPayload,
  EleveRef,
  Evaluation,
  Note,
  PERIODES,
  Periode,
  TYPES_EVALUATION,
  TypeEvaluation,
} from "../../types/evaluations";
import {
  bulkSaveNotes,
  createEvaluation,
  deleteEvaluation,
  getClasses,
  getElevesByClasse,
  getEvaluations,
  getMatieres,
  getNotes,
  getProfesseurs,
  updateEvaluation,
  UtilisateurRef,
} from "../../services/evaluationsService";
import "./Evaluations.css";

interface EvaluationsProps {
  user: User;
}

interface SaisieRow {
  valeur: string;
  appreciation: string;
}

const classeLabel = (classe?: Evaluation["classe"]) => {
  if (!classe) return "—";
  return classe.niveau
    ? `${classe.niveau.nom} - ${classe.nom}`
    : classe.nom;
};

const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const average = (values: number[]) =>
  values.length
    ? (values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(2)
    : "—";

export default function Evaluations({ user }: EvaluationsProps) {
  const isDirecteur = user.role === "DIRECTEUR";

  const [classes, setClasses] = useState<Classe[]>([]);
  const [matieres, setMatieres] = useState<Matiere[]>([]);
  const [professeurs, setProfesseurs] = useState<UtilisateurRef[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [classeFilter, setClasseFilter] = useState("");
  const [matiereFilter, setMatiereFilter] = useState("");
  const [periodeFilter, setPeriodeFilter] = useState("");

  const [selected, setSelected] = useState<Evaluation | null>(null);
  const [eleves, setEleves] = useState<EleveRef[]>([]);
  const [saisie, setSaisie] = useState<Record<string, SaisieRow>>({});
  const [saving, setSaving] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const formDialogRef = useDialogA11y<HTMLFormElement>({ open: formOpen, onClose: () => setFormOpen(false) });
  const [editing, setEditing] = useState<Evaluation | null>(null);
  const [form, setForm] = useState({
    titre: "",
    type: "DEVOIR" as TypeEvaluation,
    classeId: "",
    matiereId: "",
    professeurId: "",
    coefficient: "1",
    periode: "TRIMESTRE" as Periode,
    numeroPeriode: "1",
    dateEvaluation: new Date().toISOString().slice(0, 10),
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(
    async (filters: { classeId?: string; matiereId?: string; periode?: Periode }) => {
      const [evals, allNotes] = await Promise.all([
        getEvaluations(filters),
        getNotes(),
      ]);
      setEvaluations(evals);
      setNotes(allNotes);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getClasses(),
      getMatieres(),
      isDirecteur ? getProfesseurs() : Promise.resolve([]),
    ])
      .then(([c, m, p]) => {
        if (!cancelled) {
          setClasses(c);
          setMatieres(m);
          setProfesseurs(p);
        }
      })
      .catch(() => !cancelled && setError("Impossible de charger les référentiels."));

    return () => {
      cancelled = true;
    };
  }, [isDirecteur]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    refresh({
      classeId: classeFilter || undefined,
      matiereId: matiereFilter || undefined,
      periode: (periodeFilter || undefined) as Periode | undefined,
    })
      .catch(() => !cancelled && setError("Impossible de charger les évaluations."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [classeFilter, matiereFilter, periodeFilter, refresh]);

  const notesByEvaluation = useMemo(() => {
    const map: Record<string, Note[]> = {};
    notes.forEach((note) => {
      (map[note.evaluationId] ??= []).push(note);
    });
    return map;
  }, [notes]);

  const openForm = (evaluation?: Evaluation) => {
    setFormError(null);
    if (evaluation) {
      setEditing(evaluation);
      setForm({
        titre: evaluation.titre,
        type: evaluation.type,
        classeId: evaluation.classeId,
        matiereId: evaluation.matiereId,
        professeurId: evaluation.professeurId ?? "",
        coefficient: String(evaluation.coefficient),
        periode: evaluation.periode,
        numeroPeriode: String(evaluation.numeroPeriode),
        dateEvaluation: evaluation.dateEvaluation.slice(0, 10),
      });
    } else {
      setEditing(null);
      setForm({
        titre: "",
        type: "DEVOIR",
        classeId: classeFilter || classes[0]?.id || "",
        matiereId: matiereFilter || matieres[0]?.id || "",
        professeurId: "",
        coefficient: "1",
        periode: (periodeFilter || "TRIMESTRE") as Periode,
        numeroPeriode: "1",
        dateEvaluation: new Date().toISOString().slice(0, 10),
      });
    }
    setFormOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    const payload: CreateEvaluationPayload = {
      titre: form.titre.trim(),
      type: form.type,
      classeId: form.classeId,
      matiereId: form.matiereId,
      coefficient: Number(form.coefficient),
      periode: form.periode,
      numeroPeriode: Number(form.numeroPeriode),
      dateEvaluation: form.dateEvaluation,
      ...(isDirecteur && form.professeurId
        ? { professeurId: form.professeurId }
        : {}),
    };

    try {
      if (editing) {
        await updateEvaluation(editing.id, payload);
        setSuccess("Évaluation mise à jour.");
      } else {
        await createEvaluation(payload);
        setSuccess("Évaluation créée.");
      }
      setFormOpen(false);
      await refresh({
        classeId: classeFilter || undefined,
        matiereId: matiereFilter || undefined,
        periode: (periodeFilter || undefined) as Periode | undefined,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally {
      setSubmitting(false);
    }
  };

  const openSaisie = async (evaluation: Evaluation) => {
    setError(null);
    setSuccess(null);
    try {
      const [classeEleves, evalNotes] = await Promise.all([
        getElevesByClasse(evaluation.classeId),
        getNotes({ evaluationId: evaluation.id }),
      ]);
      const map: Record<string, SaisieRow> = {};
      classeEleves.forEach((eleve) => {
        const existing = evalNotes.find((n) => n.eleveId === eleve.id);
        map[eleve.id] = {
          valeur: existing ? String(existing.valeur) : "",
          appreciation: existing?.appreciation ?? "",
        };
      });
      setEleves(classeEleves);
      setSaisie(map);
      setSelected(evaluation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les élèves.");
    }
  };

  const saveNotes = async () => {
    if (!selected) return;
    const notesToSave = Object.entries(saisie)
      .filter(([, row]) => row.valeur.trim() !== "")
      .map(([eleveId, row]) => ({
        eleveId,
        valeur: Number(row.valeur.replace(",", ".")),
        ...(row.appreciation.trim() ? { appreciation: row.appreciation.trim() } : {}),
      }));

    if (notesToSave.length === 0) {
      setError("Saisissez au moins une note avant d'enregistrer.");
      return;
    }
    if (notesToSave.some((n) => Number.isNaN(n.valeur) || n.valeur < 0 || n.valeur > 20)) {
      setError("Chaque note doit être comprise entre 0 et 20.");
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await bulkSaveNotes(selected.id, notesToSave);
      setSuccess(`${notesToSave.length} note(s) enregistrée(s).`);
      await refresh({
        classeId: classeFilter || undefined,
        matiereId: matiereFilter || undefined,
        periode: (periodeFilter || undefined) as Periode | undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'enregistrement des notes.");
    } finally {
      setSaving(false);
    }
  };

  const removeEvaluation = async (evaluation: Evaluation) => {
    if (!confirm(`Supprimer « ${evaluation.titre} » et toutes ses notes ?`)) return;
    try {
      await deleteEvaluation(evaluation.id);
      setSelected(null);
      setSuccess("Évaluation supprimée.");
      await refresh({
        classeId: classeFilter || undefined,
        matiereId: matiereFilter || undefined,
        periode: (periodeFilter || undefined) as Periode | undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible.");
    }
  };

  return (
    <div className="eval-page">
      <header className="eval-header">
        <div>
          <p className="eval-eyebrow">Pédagogie</p>
          <h1 className="eval-title">Évaluations &amp; notes</h1>
          <p className="eval-subtitle">
            Créez vos évaluations, saisissez les notes par classe et suivez les moyennes.
          </p>
        </div>
        <button className="eval-btn eval-btn--primary" onClick={() => openForm()}>
          + Nouvelle évaluation
        </button>
      </header>

      <div className="eval-filters">
        <label className="eval-field">
          <span>Classe</span>
          <select value={classeFilter} onChange={(e) => setClasseFilter(e.target.value)}>
            <option value="">Toutes les classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.niveau ? `${c.niveau.nom} - ` : ""}
                {c.nom}
              </option>
            ))}
          </select>
        </label>
        <label className="eval-field">
          <span>Matière</span>
          <select value={matiereFilter} onChange={(e) => setMatiereFilter(e.target.value)}>
            <option value="">Toutes les matières</option>
            {matieres.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nom}
              </option>
            ))}
          </select>
        </label>
        <label className="eval-field">
          <span>Période</span>
          <select value={periodeFilter} onChange={(e) => setPeriodeFilter(e.target.value)}>
            <option value="">Toutes les périodes</option>
            {PERIODES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <div className="eval-alert eval-alert--error">{error}</div>}
      {success && <div className="eval-alert eval-alert--success">{success}</div>}

      {loading ? (
        <p className="eval-empty">Chargement…</p>
      ) : evaluations.length === 0 ? (
        <p className="eval-empty">
          Aucune évaluation pour cette sélection. Créez-en une pour commencer la saisie des notes.
        </p>
      ) : (
        <div className="eval-grid">
          {evaluations.map((ev) => {
            const evNotes = notesByEvaluation[ev.id] ?? [];
            return (
              <article key={ev.id} className="eval-card">
                <div className="eval-card-top">
                  <span className={`eval-badge eval-badge--${ev.type.toLowerCase()}`}>
                    {ev.type}
                  </span>
                  <span className="eval-card-date">{formatDate(ev.dateEvaluation)}</span>
                </div>
                <h2>{ev.titre}</h2>
                <p className="eval-card-meta">
                  {ev.matiere?.nom ?? "Matière"} · {classeLabel(ev.classe)}
                </p>
                <p className="eval-card-meta">
                  {ev.periode} {ev.numeroPeriode} · Coefficient {ev.coefficient}
                  {ev.professeur && ` · ${ev.professeur.prenom} ${ev.professeur.nom}`}
                </p>
                <div className="eval-card-footer">
                  <span>
                    {evNotes.length} note(s) · Moyenne {average(evNotes.map((n) => Number(n.valeur)))}/20
                  </span>
                  <div className="eval-card-actions">
                    <button className="eval-btn" onClick={() => openForm(ev)}>
                      Modifier
                    </button>
                    <button
                      className="eval-btn eval-btn--primary"
                      onClick={() => openSaisie(ev)}
                    >
                      Saisir les notes
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selected && (
        <section className="eval-saisie">
          <div className="eval-saisie-header">
            <div>
              <p className="eval-eyebrow">Saisie par lot</p>
              <h2>
                {selected.titre} — {classeLabel(selected.classe)}
              </h2>
              <p className="eval-subtitle">
                {selected.matiere?.nom} · {selected.periode} {selected.numeroPeriode} ·
                Coefficient {selected.coefficient}
              </p>
            </div>
            <div className="eval-card-actions">
              <button className="eval-btn eval-btn--danger" onClick={() => removeEvaluation(selected)}>
                Supprimer l’évaluation
              </button>
              <button className="eval-btn" onClick={() => setSelected(null)}>
                Fermer
              </button>
              <button
                className="eval-btn eval-btn--primary"
                onClick={saveNotes}
                disabled={saving}
              >
                {saving ? "Enregistrement…" : "Enregistrer les notes"}
              </button>
            </div>
          </div>

          {eleves.length === 0 ? (
            <p className="eval-empty">Aucun élève inscrit dans cette classe.</p>
          ) : (
            <div className="eval-table-wrap">
              <table className="eval-table">
                <thead>
                  <tr>
                    <th>Élève</th>
                    <th>Matricule</th>
                    <th>Note /20</th>
                    <th>Appréciation</th>
                  </tr>
                </thead>
                <tbody>
                  {eleves.map((eleve) => (
                    <tr key={eleve.id}>
                      <td>
                        {eleve.utilisateur.nom} {eleve.utilisateur.prenom}
                      </td>
                      <td>{eleve.matricule}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max="20"
                          step="0.25"
                          className="eval-note-input"
                          aria-label={`Note de ${eleve.prenom} ${eleve.nom}`}
                          placeholder="—"
                          value={saisie[eleve.id]?.valeur ?? ""}
                          onChange={(e) =>
                            setSaisie((prev) => ({
                              ...prev,
                              [eleve.id]: {
                                valeur: e.target.value,
                                appreciation: prev[eleve.id]?.appreciation ?? "",
                              },
                            }))
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          maxLength={500}
                          className="eval-app-input"
                          aria-label={`Appréciation pour ${eleve.prenom} ${eleve.nom}`}
                          placeholder="Appréciation…"
                          value={saisie[eleve.id]?.appreciation ?? ""}
                          onChange={(e) =>
                            setSaisie((prev) => ({
                              ...prev,
                              [eleve.id]: {
                                valeur: prev[eleve.id]?.valeur ?? "",
                                appreciation: e.target.value,
                              },
                            }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {formOpen && (
        <div className="eval-overlay" onClick={() => setFormOpen(false)}>
          <form
            ref={formDialogRef}
            className="eval-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="eval-modal-title"
            onSubmit={submitForm}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="eval-modal-header">
              <h2 id="eval-modal-title">{editing ? "Modifier l’évaluation" : "Nouvelle évaluation"}</h2>
              <button
                type="button"
                className="eval-close"
                onClick={() => setFormOpen(false)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            {formError && <div className="eval-alert eval-alert--error">{formError}</div>}

            <div className="eval-form-grid">
              <label className="eval-field eval-field--wide">
                <span>Titre</span>
                <input
                  required
                  maxLength={255}
                  value={form.titre}
                  onChange={(e) => setForm({ ...form, titre: e.target.value })}
                  placeholder="Ex. Contrôle de mathématiques n°1"
                />
              </label>
              <label className="eval-field">
                <span>Type</span>
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm({ ...form, type: e.target.value as TypeEvaluation })
                  }
                >
                  {TYPES_EVALUATION.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="eval-field">
                <span>Coefficient</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.25"
                  required
                  value={form.coefficient}
                  onChange={(e) => setForm({ ...form, coefficient: e.target.value })}
                />
              </label>
              <label className="eval-field">
                <span>Classe</span>
                <select
                  required
                  value={form.classeId}
                  onChange={(e) => setForm({ ...form, classeId: e.target.value })}
                >
                  <option value="">Choisir…</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.niveau ? `${c.niveau.nom} - ` : ""}
                      {c.nom}
                    </option>
                  ))}
                </select>
              </label>
              <label className="eval-field">
                <span>Matière</span>
                <select
                  required
                  value={form.matiereId}
                  onChange={(e) => setForm({ ...form, matiereId: e.target.value })}
                >
                  <option value="">Choisir…</option>
                  {matieres.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nom}
                    </option>
                  ))}
                </select>
              </label>
              {isDirecteur && (
                <label className="eval-field">
                  <span>Professeur</span>
                  <select
                    value={form.professeurId}
                    onChange={(e) => setForm({ ...form, professeurId: e.target.value })}
                  >
                    <option value="">Moi-même</option>
                    {professeurs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.prenom} {p.nom}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="eval-field">
                <span>Période</span>
                <select
                  value={form.periode}
                  onChange={(e) =>
                    setForm({ ...form, periode: e.target.value as Periode })
                  }
                >
                  {PERIODES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="eval-field">
                <span>Numéro de période</span>
                <input
                  type="number"
                  min="1"
                  required
                  value={form.numeroPeriode}
                  onChange={(e) => setForm({ ...form, numeroPeriode: e.target.value })}
                />
              </label>
              <label className="eval-field">
                <span>Date de l’évaluation</span>
                <input
                  type="date"
                  required
                  value={form.dateEvaluation}
                  onChange={(e) => setForm({ ...form, dateEvaluation: e.target.value })}
                />
              </label>
            </div>

            <div className="eval-modal-actions">
              <button
                type="button"
                className="eval-btn"
                onClick={() => setFormOpen(false)}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="eval-btn eval-btn--primary"
                disabled={submitting}
              >
                {submitting ? "Enregistrement…" : editing ? "Mettre à jour" : "Créer"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
