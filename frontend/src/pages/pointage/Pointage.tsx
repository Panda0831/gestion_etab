import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { User } from "../../types/auth";
import AlertBanner from "../../components/ui/AlertBanner";
import {
  FiltresPointage,
  Pointage,
  STATUTS_POINTAGE,
  StatutPointage,
  getMonPointage,
  pointerMonArrivee,
  pointerMonDepart,
} from "../../services/pointageService";
import "./Pointage.css";

const LIMITE_HISTORIQUE = 10;

const LABELS_STATUT: Record<string, string> = {
  PRESENT: "Présent",
  RETARD: "En retard",
  ABSENT: "Absent",
};

function libelleStatut(statut: string): string {
  return LABELS_STATUT[statut] ?? statut;
}

function classeBadgeStatut(statut: string): string {
  if (statut === "PRESENT") return "ptg-badge ptg-badge-present";
  if (statut === "RETARD") return "ptg-badge ptg-badge-retard";
  if (statut === "ABSENT") return "ptg-badge ptg-badge-absent";
  return "ptg-badge ptg-badge-neutre";
}

function formatDatePointage(iso?: string | null): string {
  if (!iso) return "—";
  const jour = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return "—";
  const [annee, mois, jourMois] = jour.split("-");
  return `${jourMois}/${mois}/${annee}`;
}

function formatHeurePointage(iso?: string | null): string {
  if (!iso || iso.length < 16) return "—";
  const heure = iso.slice(11, 16);
  return /^\d{2}:\d{2}$/.test(heure) ? heure : "—";
}

function jourIsoCourant(): string {
  return new Date().toISOString().slice(0, 10);
}

function messageErreur(err: unknown, repli: string): string {
  return err instanceof Error && err.message ? err.message : repli;
}

interface FiltresBarreProps {
  statut: StatutPointage | "";
  dateDebut: string;
  dateFin: string;
  onStatutChange: (statut: StatutPointage | "") => void;
  onDateDebutChange: (date: string) => void;
  onDateFinChange: (date: string) => void;
  onReinitialiser: () => void;
  prefixeId: string;
}

function FiltresBarre({
  statut,
  dateDebut,
  dateFin,
  onStatutChange,
  onDateDebutChange,
  onDateFinChange,
  onReinitialiser,
  prefixeId,
}: FiltresBarreProps) {
  const aDesFiltres = Boolean(statut || dateDebut || dateFin);
  return (
    <div className="ptg-filtres" role="group" aria-label="Filtres du pointage">
      <div className="ptg-champ">
        <label htmlFor={`${prefixeId}-statut`}>Statut</label>
        <select
          id={`${prefixeId}-statut`}
          value={statut}
          onChange={(e) => onStatutChange(e.target.value as StatutPointage | "")}
        >
          <option value="">Tous les statuts</option>
          {STATUTS_POINTAGE.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="ptg-champ">
        <label htmlFor={`${prefixeId}-debut`}>Date de début</label>
        <input
          id={`${prefixeId}-debut`}
          type="date"
          value={dateDebut}
          onChange={(e) => onDateDebutChange(e.target.value)}
        />
      </div>
      <div className="ptg-champ">
        <label htmlFor={`${prefixeId}-fin`}>Date de fin</label>
        <input
          id={`${prefixeId}-fin`}
          type="date"
          value={dateFin}
          onChange={(e) => onDateFinChange(e.target.value)}
        />
      </div>
      {aDesFiltres && (
        <button
          type="button"
          className="ptg-btn ptg-btn-secondary"
          onClick={onReinitialiser}
        >
          Réinitialiser les filtres
        </button>
      )}
    </div>
  );
}

function EtatChargement() {
  return (
    <div className="dash-empty">
      <motion.div
        className="dash-spinner"
        animate={{ rotate: 360 }}
        transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
      />
      <span>Chargement...</span>
    </div>
  );
}

function PaginationPointage({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <div className="pagination">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Précédent
      </button>
      <span>
        Page {page} / {Math.max(totalPages, 1)}
      </span>
      <button
        type="button"
        disabled={totalPages === 0 || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Suivant
      </button>
    </div>
  );
}

function VueProfesseur() {
  const jourAujourdhui = jourIsoCourant();

  const [pointageJour, setPointageJour] = useState<Pointage | null>(null);
  const [chargementJour, setChargementJour] = useState(true);

  const [historique, setHistorique] = useState<Pointage[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [chargementHistorique, setChargementHistorique] = useState(true);

  const [statutFiltre, setStatutFiltre] = useState<StatutPointage | "">("");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");

  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const [actionEnCours, setActionEnCours] = useState(false);

  const chargerJour = useCallback(async () => {
    try {
      const res = await getMonPointage({ date: jourAujourdhui, page: 1, limit: 1 });
      setPointageJour(res.data[0] ?? null);
    } catch (err) {
      setErreur(
        messageErreur(err, "Impossible de charger votre pointage du jour."),
      );
    } finally {
      setChargementJour(false);
    }
  }, [jourAujourdhui]);

  const chargerHistorique = useCallback(async () => {
    try {
      const filtres: FiltresPointage = { page, limit: LIMITE_HISTORIQUE };
      if (statutFiltre) filtres.statut = statutFiltre;
      if (dateDebut) filtres.dateDebut = dateDebut;
      if (dateFin) filtres.dateFin = dateFin;
      const res = await getMonPointage(filtres);
      setHistorique(res.data);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      if (res.totalPages > 0 && page > res.totalPages) {
        setPage(res.totalPages);
      }
    } catch (err) {
      setErreur(messageErreur(err, "Impossible de charger votre historique."));
    } finally {
      setChargementHistorique(false);
    }
  }, [page, statutFiltre, dateDebut, dateFin]);

  useEffect(() => {
    void chargerJour();
  }, [chargerJour]);

  useEffect(() => {
    void chargerHistorique();
  }, [chargerHistorique]);

  const handlePointerArrivee = async () => {
    setErreur(null);
    setSucces(null);
    setActionEnCours(true);
    try {
      const pointage = await pointerMonArrivee();
      setPointageJour(pointage);
      setSucces("Votre arrivée a bien été enregistrée.");
      await chargerHistorique();
    } catch (err) {
      setErreur(
        messageErreur(err, "Impossible d’enregistrer votre arrivée."),
      );
    } finally {
      setActionEnCours(false);
    }
  };

  const handlePointerDepart = async () => {
    setErreur(null);
    setSucces(null);
    setActionEnCours(true);
    try {
      const pointage = await pointerMonDepart();
      setPointageJour(pointage);
      setSucces("Votre départ a bien été enregistré.");
      await chargerHistorique();
    } catch (err) {
      setErreur(
        messageErreur(err, "Impossible d’enregistrer votre départ."),
      );
    } finally {
      setActionEnCours(false);
    }
  };

  const handleReinitialiser = () => {
    setStatutFiltre("");
    setDateDebut("");
    setDateFin("");
    setPage(1);
  };

  const arriveeDejaPointee = pointageJour !== null;
  const departDejaPointe = Boolean(pointageJour?.heureDepart);

  return (
    <motion.div
      className="dash-container ptg-page"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
    >
      <div className="dash-welcome ptg-welcome">
        <Link to="/" className="ptg-retour">
          Retour au tableau de bord
        </Link>
        <h1>Pointage</h1>
        <p>Enregistrez votre arrivée et votre départ et consultez votre historique.</p>
      </div>

      {erreur && <AlertBanner type="error" message={erreur} />}
      {succes && <AlertBanner type="success" message={succes} />}

      <div className="dash-card ptg-card">
        <div className="dash-card-header">
          <h3>Mon pointage du jour</h3>
          <span className="dash-card-badge">
            {formatDatePointage(jourAujourdhui)}
          </span>
        </div>

        {chargementJour ? (
          <EtatChargement />
        ) : (
          <>
            <div className="ptg-jour-infos">
              <div className="ptg-info-bloc">
                <span className="ptg-info-label">Heure d’arrivée</span>
                <span className="ptg-info-valeur">
                  {formatHeurePointage(pointageJour?.heureArrivee)}
                </span>
              </div>
              <div className="ptg-info-bloc">
                <span className="ptg-info-label">Heure de départ</span>
                <span className="ptg-info-valeur">
                  {formatHeurePointage(pointageJour?.heureDepart)}
                </span>
              </div>
              <div className="ptg-info-bloc">
                <span className="ptg-info-label">Statut</span>
                {pointageJour ? (
                  <span className={classeBadgeStatut(pointageJour.statut)}>
                    {libelleStatut(pointageJour.statut)}
                  </span>
                ) : (
                  <span className="ptg-badge ptg-badge-neutre">Non pointé</span>
                )}
              </div>
            </div>

            <div className="ptg-actions">
              <button
                type="button"
                className="ptg-btn ptg-btn-primary"
                disabled={arriveeDejaPointee || actionEnCours}
                onClick={handlePointerArrivee}
              >
                {actionEnCours && !arriveeDejaPointee
                  ? "Enregistrement…"
                  : "Pointer mon arrivée"}
              </button>
              <button
                type="button"
                className="ptg-btn ptg-btn-secondary"
                disabled={
                  !pointageJour?.heureArrivee || departDejaPointe || actionEnCours
                }
                onClick={handlePointerDepart}
              >
                Pointer mon départ
              </button>
            </div>
            <p className="ptg-aide">
              {arriveeDejaPointee
                ? departDejaPointe
                  ? "Votre arrivée et votre départ ont été enregistrés pour aujourd’hui."
                  : "Votre arrivée est déjà enregistrée. Pensez à pointer votre départ en fin de journée."
                : "L’heure enregistrée est celle du serveur. Le statut est « En retard » après l’heure limite de pointage."}
            </p>
          </>
        )}
      </div>

      <div className="dash-card ptg-card">
        <div className="dash-card-header">
          <h3>Mon historique</h3>
          <span className="dash-card-badge">{total}</span>
        </div>

        <FiltresBarre
          statut={statutFiltre}
          dateDebut={dateDebut}
          dateFin={dateFin}
          onStatutChange={(s) => {
            setChargementHistorique(true);
            setStatutFiltre(s);
            setPage(1);
          }}
          onDateDebutChange={(d) => {
            setChargementHistorique(true);
            setDateDebut(d);
            setPage(1);
          }}
          onDateFinChange={(d) => {
            setChargementHistorique(true);
            setDateFin(d);
            setPage(1);
          }}
          onReinitialiser={() => {
            setChargementHistorique(true);
            handleReinitialiser();
          }}
          prefixeId="ptg-moi-filtre"
        />

        {chargementHistorique ? (
          <EtatChargement />
        ) : historique.length === 0 ? (
          <div className="dash-empty">
            <span>Aucun pointage trouvé pour ces critères.</span>
            {Boolean(statutFiltre || dateDebut || dateFin) && (
              <button
                type="button"
                className="ptg-btn ptg-btn-secondary ptg-btn-sm"
                onClick={() => {
                  setChargementHistorique(true);
                  handleReinitialiser();
                }}
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="ptg-table-wrap">
              <table className="eleves-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Heure d’arrivée</th>
                    <th>Heure de départ</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {historique.map((p) => (
                    <tr key={p.id}>
                      <td>{formatDatePointage(p.datePointage)}</td>
                      <td>{formatHeurePointage(p.heureArrivee)}</td>
                      <td>{formatHeurePointage(p.heureDepart)}</td>
                      <td>
                        <span className={classeBadgeStatut(p.statut)}>
                          {libelleStatut(p.statut)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationPointage
              page={page}
              totalPages={totalPages}
              onPageChange={(p) => {
                setChargementHistorique(true);
                setPage(p);
              }}
            />
          </>
        )}
      </div>
    </motion.div>
  );
}

export default function Pointage({ user }: { user: User | null }) {
  if (user?.role === "PROFESSEUR") {
    return <VueProfesseur />;
  }

  return (
    <div className="dash-container ptg-page">
      <div className="dash-welcome ptg-welcome">
        <Link to="/" className="ptg-retour">
          Retour au tableau de bord
        </Link>
        <h1>Pointage</h1>
      </div>
      <div className="dash-card ptg-card">
        <div className="dash-card-header">
          <h3>Gestion du pointage</h3>
        </div>
      </div>
    </div>
  );
}
