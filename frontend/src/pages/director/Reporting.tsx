import { useCallback, useEffect, useState } from "react";
import { Classe, Matiere } from "../../types/structure";
import { PERIODES, Periode } from "../../types/evaluations";
import {
  getReportingPedagogie,
  ReportingPedagogie,
  ReportingFilters,
} from "../../services/reportingService";
import { get } from "../../services/api";
import "./Reporting.css";

const currentYear = () => {
  const year = new Date().getFullYear();
  return `${year}-${year + 1}`;
};

const TauxBar = ({ value }: { value: number }) => (
  <div className="rpt-bar">
    <div className="rpt-bar-track">
      <div
        className={`rpt-bar-fill ${value < 50 ? "rpt-bar-fill--low" : ""}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
    <span>{value.toFixed(1)} %</span>
  </div>
);

export default function Reporting() {
  const [classes, setClasses] = useState<Classe[]>([]);
  const [matieres, setMatieres] = useState<Matiere[]>([]);
  const [filters, setFilters] = useState<ReportingFilters>({
    anneeScolaire: currentYear(),
  });
  const [report, setReport] = useState<ReportingPedagogie | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([get<Classe[]>("/classe"), get<Matiere[]>("/matiere")])
      .then(([c, m]) => {
        if (!cancelled) {
          setClasses(c);
          setMatieres(m);
        }
      })
      .catch(() => !cancelled && setError("Impossible de charger les référentiels."));
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async (current: ReportingFilters) => {
    setLoading(true);
    setError(null);
    try {
      setReport(await getReportingPedagogie(current));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger le reporting pédagogique.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(filters);
  }, [filters, load]);

  const update = (key: keyof ReportingFilters, value: string) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value === "" ? undefined : key === "numeroPeriode" ? Number(value) : value,
    }));
  };

  return (
    <div className="rpt-page">
      <header className="rpt-header">
        <div>
          <p className="rpt-eyebrow">Pilotage &amp; reporting</p>
          <h1 className="rpt-title">Résultats pédagogiques</h1>
          <p className="rpt-subtitle">
            Moyennes et taux de réussite par classe, matière et période, calculés
            depuis les notes saisies.
          </p>
        </div>
        {report && (
          <span className="rpt-seuil">
            Seuil de rattrapage : {report.seuilRattrapage}/20
          </span>
        )}
      </header>

      <div className="rpt-filters">
        <label className="rpt-field">
          <span>Classe</span>
          <select
            value={filters.classeId ?? ""}
            onChange={(e) => update("classeId", e.target.value)}
          >
            <option value="">Toutes les classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.niveau ? `${c.niveau.nom} - ` : ""}
                {c.nom}
              </option>
            ))}
          </select>
        </label>
        <label className="rpt-field">
          <span>Matière</span>
          <select
            value={filters.matiereId ?? ""}
            onChange={(e) => update("matiereId", e.target.value)}
          >
            <option value="">Toutes les matières</option>
            {matieres.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nom}
              </option>
            ))}
          </select>
        </label>
        <label className="rpt-field">
          <span>Période</span>
          <select
            value={filters.periode ?? ""}
            onChange={(e) => update("periode", e.target.value)}
          >
            <option value="">Toutes les périodes</option>
            {PERIODES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="rpt-field">
          <span>N° période</span>
          <select
            value={filters.numeroPeriode ?? ""}
            onChange={(e) => update("numeroPeriode", e.target.value)}
          >
            <option value="">Tous</option>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="rpt-field">
          <span>Année scolaire</span>
          <input
            pattern="\d{4}-\d{4}"
            placeholder="2026-2027"
            value={filters.anneeScolaire ?? ""}
            onChange={(e) => update("anneeScolaire", e.target.value)}
          />
        </label>
      </div>

      {error && <div className="rpt-alert rpt-alert--error">{error}</div>}

      {loading && !report ? (
        <p className="rpt-empty">Chargement…</p>
      ) : report && (
        <>
          <div className="rpt-kpis">
            <div className="rpt-kpi">
              <span>Moyenne générale</span>
              <strong>{report.resume.moyenneGenerale.toFixed(2)}/20</strong>
            </div>
            <div className="rpt-kpi">
              <span>Taux de réussite</span>
              <strong>{report.resume.tauxReussite.toFixed(1)} %</strong>
            </div>
            <div className="rpt-kpi">
              <span>Élèves évalués</span>
              <strong>{report.resume.totalEleves}</strong>
            </div>
            <div className="rpt-kpi">
              <span>Notes / Évaluations</span>
              <strong>
                {report.resume.totalNotes} / {report.resume.totalEvaluations}
              </strong>
            </div>
          </div>

          <div className="rpt-grid">
            <section className="rpt-card">
              <h2>Par classe</h2>
              {report.parClasse.length === 0 ? (
                <p className="rpt-empty-inline">Aucune donnée.</p>
              ) : (
                <div className="rpt-table-wrap">
                  <table className="rpt-table">
                    <thead>
                      <tr>
                        <th>Classe</th>
                        <th>Effectif</th>
                        <th>Moyenne</th>
                        <th>Réussite</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.parClasse.map((row) => (
                        <tr key={row.classeId}>
                          <td>
                            <strong>{row.nom}</strong>
                            <small>{row.niveauNom}</small>
                          </td>
                          <td>{row.effectif}</td>
                          <td>{row.moyenne.toFixed(2)}/20</td>
                          <td>
                            <TauxBar value={row.tauxReussite} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rpt-card">
              <h2>Par matière</h2>
              {report.parMatiere.length === 0 ? (
                <p className="rpt-empty-inline">Aucune donnée.</p>
              ) : (
                <div className="rpt-table-wrap">
                  <table className="rpt-table">
                    <thead>
                      <tr>
                        <th>Matière</th>
                        <th>Coef.</th>
                        <th>Moyenne</th>
                        <th>Réussite</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.parMatiere.map((row) => (
                        <tr key={row.matiereId}>
                          <td>
                            <strong>{row.nom}</strong>
                            <small>{row.totalNotes} note(s)</small>
                          </td>
                          <td>{row.coefficient}</td>
                          <td>{row.moyenne.toFixed(2)}/20</td>
                          <td>
                            <TauxBar value={row.tauxReussite} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rpt-card">
              <h2>Par période</h2>
              {report.parPeriode.length === 0 ? (
                <p className="rpt-empty-inline">Aucune donnée.</p>
              ) : (
                <div className="rpt-table-wrap">
                  <table className="rpt-table">
                    <thead>
                      <tr>
                        <th>Période</th>
                        <th>Élèves</th>
                        <th>Moyenne</th>
                        <th>Réussite</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.parPeriode.map((row) => (
                        <tr key={`${row.periode}-${row.numeroPeriode}`}>
                          <td>
                            <strong>
                              {row.periode} {row.numeroPeriode}
                            </strong>
                          </td>
                          <td>{row.moyennes?.length ?? 0}</td>
                          <td>{row.moyenne.toFixed(2)}/20</td>
                          <td>
                            <TauxBar value={row.tauxReussite} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
