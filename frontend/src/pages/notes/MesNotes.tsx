import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { User } from "../../types/auth";
import { Note, Periode } from "../../types/evaluations";
import { Enfant, getMesEnfants, getMesNotes } from "../../services/notesService";
import "./MesNotes.css";

interface MesNotesProps {
  user: User;
}

interface MatiereAgg {
  id: string;
  nom: string;
  coefficient: number;
  moyenne: number;
  notes: Note[];
}

interface PeriodeAgg {
  key: string;
  periode: Periode;
  numeroPeriode: number;
  matieres: MatiereAgg[];
  moyenneGenerale: number;
}

const arrondir = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const num = (value: number | string | undefined | null) => Number(value ?? 0);

const grouperParPeriode = (notes: Note[]): PeriodeAgg[] => {
  const periodes = new Map<string, Note[]>();
  notes.forEach((note) => {
    const ev = note.evaluation;
    if (!ev || !ev.matiere) return;
    const key = `${ev.periode}-${ev.numeroPeriode}`;
    const list = periodes.get(key) ?? [];
    list.push(note);
    periodes.set(key, list);
  });

  const result = [...periodes.entries()].map(([key, periodeNotes]) => {
    const byMatiere = new Map<string, MatiereAgg>();
    periodeNotes.forEach((note) => {
      const ev = note.evaluation!;
      const matiere = ev.matiere!;
      const current = byMatiere.get(matiere.id) ?? {
        id: matiere.id,
        nom: matiere.nom,
        coefficient: num(matiere.coefficient),
        moyenne: 0,
        notes: [],
      };
      current.notes.push(note);
      byMatiere.set(matiere.id, current);
    });

    const matieres = [...byMatiere.values()].map((m) => {
      const total = m.notes.reduce(
        (sum, n) => sum + num(n.valeur) * num(n.evaluation!.coefficient),
        0,
      );
      const coefs = m.notes.reduce(
        (sum, n) => sum + num(n.evaluation!.coefficient),
        0,
      );
      return { ...m, moyenne: coefs > 0 ? arrondir(total / coefs) : 0 };
    });

    const totalPondere = matieres.reduce(
      (sum, m) => sum + m.moyenne * m.coefficient,
      0,
    );
    const totalCoefs = matieres.reduce((sum, m) => sum + m.coefficient, 0);
    const sample = periodeNotes[0].evaluation!;

    return {
      key,
      periode: sample.periode,
      numeroPeriode: sample.numeroPeriode,
      matieres: matieres.sort((a, b) => a.nom.localeCompare(b.nom)),
      moyenneGenerale: totalCoefs > 0 ? arrondir(totalPondere / totalCoefs) : 0,
    };
  });

  return result.sort(
    (a, b) =>
      b.numeroPeriode - a.numeroPeriode || a.periode.localeCompare(b.periode),
  );
};

export default function MesNotes({ user }: MesNotesProps) {
  const isParent = user.role === "PARENT";

  const [enfants, setEnfants] = useState<Enfant[]>([]);
  const [selectedEnfantId, setSelectedEnfantId] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isParent) return;
    let cancelled = false;
    getMesEnfants()
      .then((list) => {
        if (cancelled) return;
        setEnfants(list);
        setSelectedEnfantId(list[0]?.id ?? "");
      })
      .catch(() => !cancelled && setError("Impossible de charger vos enfants."));
    return () => {
      cancelled = true;
    };
  }, [isParent]);

  useEffect(() => {
    if (isParent && !selectedEnfantId) {
      setNotes([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getMesNotes(isParent ? selectedEnfantId : undefined)
      .then((data) => !cancelled && setNotes(data))
      .catch(() => !cancelled && setError("Impossible de charger les notes."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [isParent, selectedEnfantId]);

  const periodes = useMemo(() => grouperParPeriode(notes), [notes]);
  const enfant = enfants.find((e) => e.id === selectedEnfantId);

  return (
    <div className="mn-page">
      <header className="mn-header">
        <div>
          <p className="mn-eyebrow">Pédagogie</p>
          <h1 className="mn-title">
            {isParent ? "Notes de mes enfants" : "Mes notes"}
          </h1>
          <p className="mn-subtitle">
            {isParent
              ? "Consultez les résultats par enfant, matière et période."
              : "Suivez vos résultats par matière et par période."}
          </p>
        </div>
        <Link className="mn-btn mn-btn--primary" to="/bulletins">
          Voir les bulletins
        </Link>
      </header>

      {isParent && (
        <div className="mn-child-bar">
          {enfants.length === 0 ? (
            <p className="mn-empty-inline">
              Aucun enfant rattaché à votre compte pour le moment.
            </p>
          ) : (
            <label className="mn-field">
              <span>Choisir un enfant</span>
              <select
                value={selectedEnfantId}
                onChange={(e) => setSelectedEnfantId(e.target.value)}
              >
                {enfants.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.utilisateur.prenom} {e.utilisateur.nom}
                    {e.classe
                      ? ` — ${e.classe.niveau ? `${e.classe.niveau.nom} - ` : ""}${e.classe.nom}`
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {enfant && (
            <p className="mn-child-meta">
              Matricule : {enfant.matricule}
              {enfant.classe?.anneeScolaire
                ? ` · Année ${enfant.classe.anneeScolaire}`
                : ""}
            </p>
          )}
        </div>
      )}

      {error && <div className="mn-alert mn-alert--error">{error}</div>}

      {loading ? (
        <p className="mn-empty">Chargement…</p>
      ) : periodes.length === 0 ? (
        <p className="mn-empty">
          Aucune note enregistrée{enfant ? " pour cet enfant" : ""} pour le moment.
        </p>
      ) : (
        periodes.map((p) => (
          <section key={p.key} className="mn-section">
            <div className="mn-section-header">
              <h2>
                {p.periode} {p.numeroPeriode}
              </h2>
              <span className="mn-moyenne">
                Moyenne générale : <strong>{p.moyenneGenerale.toFixed(2)}/20</strong>
              </span>
            </div>

            <div className="mn-table-wrap">
              <table className="mn-table">
                <thead>
                  <tr>
                    <th>Matière</th>
                    <th>Évaluations</th>
                    <th>Coef. matière</th>
                    <th>Moyenne</th>
                  </tr>
                </thead>
                <tbody>
                  {p.matieres.map((m) => (
                    <tr key={m.id}>
                      <td className="mn-matiere">{m.nom}</td>
                      <td>
                        <ul className="mn-notes-list">
                          {m.notes.map((n) => (
                            <li key={n.id}>
                              <span>
                                {n.evaluation!.titre} (coef.{" "}
                                {num(n.evaluation!.coefficient)})
                              </span>
                              <strong>{num(n.valeur).toFixed(2)}/20</strong>
                              {n.appreciation && (
                                <em className="mn-appreciation">
                                  {n.appreciation}
                                </em>
                              )}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td>{m.coefficient}</td>
                      <td>
                        <strong>{m.moyenne.toFixed(2)}/20</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </div>
  );
}
