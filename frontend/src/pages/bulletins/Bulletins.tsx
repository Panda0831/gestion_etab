import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { User } from "../../types/auth";
import { Classe } from "../../types/structure";
import { Bulletin } from "../../types/bulletin";
import { PERIODES, Periode } from "../../types/evaluations";
import {
  deleteBulletin,
  downloadBulletinPdf,
  genererBulletins,
  getBulletins,
  getClasses,
} from "../../services/bulletinService";
import "./Bulletins.css";

interface BulletinsProps {
  user: User;
}

const currentYear = () => {
  const year = new Date().getFullYear();
  return `${year}-${year + 1}`;
};

const num = (value: unknown) => Number(value ?? 0);

const formatMoyenne = (value: unknown) =>
  value === null || value === undefined ? "—" : num(value).toFixed(2);

export default function Bulletins({ user }: BulletinsProps) {
  const canGenerate =
    user.role === "DIRECTEUR" || user.role === "PROFESSEUR";

  const [classes, setClasses] = useState<Classe[]>([]);
  const [bulletins, setBulletins] = useState<Bulletin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const [form, setForm] = useState({
    classeId: "",
    periode: "TRIMESTRE" as Periode,
    numeroPeriode: "1",
    anneeScolaire: currentYear(),
  });

  const refresh = useCallback(async () => {
    const data = await getBulletins();
    setBulletins(data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([refresh(), canGenerate ? getClasses() : Promise.resolve([])])
      .then(([, c]) => !cancelled && setClasses(c))
      .catch(() => !cancelled && setError("Impossible de charger les bulletins."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [canGenerate, refresh]);

  const groupedByAnnee = useMemo(() => {
    const map = new Map<string, Bulletin[]>();
    bulletins.forEach((b) => {
      const list = map.get(b.anneeScolaire) ?? [];
      list.push(b);
      map.set(b.anneeScolaire, list);
    });
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [bulletins]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setGenerating(true);
    try {
      const result = await genererBulletins({
        classeId: form.classeId,
        periode: form.periode,
        numeroPeriode: Number(form.numeroPeriode),
        anneeScolaire: form.anneeScolaire,
      });
      setSuccess(`${result.count} bulletin(s) généré(s) ou mis à jour.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Génération impossible.");
    } finally {
      setGenerating(false);
    }
  };

  const remove = async (bulletin: Bulletin) => {
    if (!confirm(`Supprimer le bulletin de ${bulletin.eleve.utilisateur.prenom} ${bulletin.eleve.utilisateur.nom} ?`)) return;
    try {
      await deleteBulletin(bulletin.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible.");
    }
  };

  const download = async (bulletin: Bulletin) => {
    try {
      await downloadBulletinPdf(
        bulletin.id,
        `bulletin-${bulletin.eleve.matricule}-${bulletin.periode.toLowerCase()}-${bulletin.numeroPeriode}.pdf`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Téléchargement impossible.");
    }
  };

  const matieresOf = (bulletin: Bulletin) => {
    const map = new Map<
      string,
      { nom: string; moyenne: number; coefficient: number; notes: typeof bulletin.details }
    >();
    bulletin.details.forEach((detail) => {
      const matiere = detail.note.evaluation.matiere;
      const current = map.get(matiere.id) ?? {
        nom: matiere.nom,
        moyenne: num(detail.moyenneMatiere),
        coefficient: num(detail.coefficient),
        notes: [],
      };
      current.notes.push(detail);
      map.set(matiere.id, current);
    });
    return [...map.values()];
  };

  return (
    <div className="bul-page">
      <header className="bul-header">
        <div>
          <p className="bul-eyebrow">Pédagogie</p>
          <h1 className="bul-title">
            {canGenerate ? "Bulletins & moyennes" : "Mes bulletins"}
          </h1>
          <p className="bul-subtitle">
            {canGenerate
              ? "Calculez les moyennes pondérées par matière et éditez les bulletins en PDF."
              : "Consultez vos résultats et téléchargez vos bulletins."}
          </p>
        </div>
        {!canGenerate && (
          <Link className="bul-btn" to="/mes-notes">
            Voir mes notes
          </Link>
        )}
      </header>

      {error && <div className="bul-alert bul-alert--error">{error}</div>}
      {success && <div className="bul-alert bul-alert--success">{success}</div>}

      {canGenerate && (
        <form className="bul-generate" onSubmit={submit}>
          <h2>Générer les bulletins d’une classe</h2>
          <div className="bul-form-grid">
            <label className="bul-field">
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
            <label className="bul-field">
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
            <label className="bul-field">
              <span>Numéro de période</span>
              <input
                type="number"
                min="1"
                required
                value={form.numeroPeriode}
                onChange={(e) =>
                  setForm({ ...form, numeroPeriode: e.target.value })
                }
              />
            </label>
            <label className="bul-field">
              <span>Année scolaire</span>
              <input
                required
                pattern="\d{4}-\d{4}"
                placeholder="2026-2027"
                value={form.anneeScolaire}
                onChange={(e) =>
                  setForm({ ...form, anneeScolaire: e.target.value })
                }
              />
            </label>
          </div>
          <button
            type="submit"
            className="bul-btn bul-btn--primary"
            disabled={generating || !form.classeId}
          >
            {generating ? "Calcul en cours…" : "Calculer et générer"}
          </button>
        </form>
      )}

      {loading ? (
        <p className="bul-empty">Chargement…</p>
      ) : bulletins.length === 0 ? (
        <p className="bul-empty">Aucun bulletin disponible.</p>
      ) : (
        groupedByAnnee.map(([annee, list]) => (
          <section key={annee} className="bul-section">
            <h2>Année scolaire {annee}</h2>
            <div className="bul-grid">
              {list.map((b) => {
                const matieres = matieresOf(b);
                const isOpen = expanded === b.id;
                return (
                  <article key={b.id} className="bul-card">
                    <div className="bul-card-top">
                      <div>
                        <h3>
                          {b.eleve.utilisateur.prenom} {b.eleve.utilisateur.nom}
                        </h3>
                        <p className="bul-meta">
                          {b.eleve.matricule} · {b.periode} {b.numeroPeriode}
                        </p>
                      </div>
                      <span className="bul-mention">{b.mention ?? "—"}</span>
                    </div>

                    <div className="bul-stats">
                      <div>
                        <span>Moyenne générale</span>
                        <strong>{formatMoyenne(b.moyenneGenerale)}/20</strong>
                      </div>
                      <div>
                        <span>Rang</span>
                        <strong>{b.rang ?? "—"}</strong>
                      </div>
                      <div>
                        <span>Matières</span>
                        <strong>{matieres.length}</strong>
                      </div>
                    </div>

                    <div className="bul-actions">
                      <button
                        className="bul-btn"
                        onClick={() => setExpanded(isOpen ? null : b.id)}
                      >
                        {isOpen ? "Masquer le détail" : "Voir le détail"}
                      </button>
                      <button className="bul-btn bul-btn--primary" onClick={() => download(b)}>
                        Télécharger PDF
                      </button>
                      {canGenerate && (
                        <button className="bul-btn bul-btn--danger" onClick={() => remove(b)}>
                          Supprimer
                        </button>
                      )}
                    </div>

                    {isOpen && (
                      <div className="bul-details">
                        {matieres.length === 0 ? (
                          <p>Aucune note enregistrée pour cette période.</p>
                        ) : (
                          <table className="bul-table">
                            <thead>
                              <tr>
                                <th>Matière</th>
                                <th>Moyenne</th>
                                <th>Coef.</th>
                                <th>Évaluations</th>
                              </tr>
                            </thead>
                            <tbody>
                              {matieres.map((m) => (
                                <tr key={m.nom}>
                                  <td>{m.nom}</td>
                                  <td>{m.moyenne.toFixed(2)}/20</td>
                                  <td>{m.coefficient}</td>
                                  <td>
                                    {m.notes
                                      .map(
                                        (d) =>
                                          `${d.note.evaluation.titre} : ${num(d.note.valeur).toFixed(2)}`,
                                      )
                                      .join(" · ")}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
