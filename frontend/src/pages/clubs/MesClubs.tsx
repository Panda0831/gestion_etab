import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getClubsEvenementByUtilisateur } from "../../services/clubEvenementService";
import { get, post, del } from "../../services/api";
import { User } from "../../types/auth";
import "./MesClubs.css";

type TypeItem = "CLUB" | "EVENEMENT";

interface Membre {
  id: string;
  role: string;
  utilisateurId: string;
}

interface Item {
  id: string;
  nom: string;
  type: TypeItem;
  description?: string;
  responsableId: string | null;
  statut: string;
  dateDebut?: string | null;
  dateFin?: string | null;
  lieu?: string | null;
  membres: Membre[];
}

/** Renvoie les initiales d'un nom de club ou d'événement (max 2 lettres). */
function getInitiales(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]?.toUpperCase() ?? "")
    .join("");
}

const formaterDate = (iso?: string | null): string => {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
};

export default function MesClubs({ user }: { user: User }) {
  const [mesClubs, setMesClubs] = useState<Item[]>([]);
  const [mesEvenements, setMesEvenements] = useState<Item[]>([]);
  const [clubsDispo, setClubsDispo] = useState<Item[]>([]);
  const [evenementsDispo, setEvenementsDispo] = useState<Item[]>([]);
  const [chargement, setChargement] = useState(true);
  const [actionEnCours, setActionEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const chargerDonnees = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      const [clubPerso, eventPerso, tousClubs, tousEvents] = await Promise.all([
        getClubsEvenementByUtilisateur(user.id, "CLUB"),
        getClubsEvenementByUtilisateur(user.id, "EVENEMENT"),
        get<Item[]>("/club-evenement?type=CLUB"),
        get<Item[]>("/club-evenement?type=EVENEMENT"),
      ]);
      setMesClubs(clubPerso);
      setMesEvenements(eventPerso);

      const dejaMembres = new Set([...clubPerso, ...eventPerso].map((c) => c.id));
      const maintenant = Date.now();
      const estDisponible = (item: Item) =>
        item.statut === "VALIDE" &&
        item.responsableId !== user.id &&
        !dejaMembres.has(item.id) &&
        (item.type !== "EVENEMENT" ||
          !item.dateFin ||
          new Date(item.dateFin).getTime() >= maintenant);

      setClubsDispo(tousClubs.filter(estDisponible));
      setEvenementsDispo(tousEvents.filter(estDisponible));
    } catch (err) {
      setErreur((err as Error).message || "Impossible de charger les clubs et événements.");
    } finally {
      setChargement(false);
    }
  }, [user.id]);

  useEffect(() => {
    chargerDonnees();
  }, [chargerDonnees]);

  const rejoindre = async (item: Item) => {
    setActionEnCours(item.id);
    setErreur(null);
    setSucces(null);
    try {
      await post("/club-evenement-membre", {
        clubEvenementId: item.id,
        utilisateurId: user.id,
        role: "MEMBRE",
      });
      setSucces(
        item.type === "CLUB"
          ? `Vous avez rejoint le club « ${item.nom} » !`
          : `Vous êtes inscrit à l'événement « ${item.nom} » !`,
      );
      await chargerDonnees();
    } catch (err) {
      setErreur((err as Error).message || "Impossible de rejoindre ce club ou événement.");
    } finally {
      setActionEnCours(null);
    }
  };

  const quitter = async (item: Item) => {
    setErreur(null);
    setSucces(null);

    if (item.responsableId === user.id) {
      alert(
        `❌ Action impossible : Vous êtes le responsable de « ${item.nom} ». Vous devez nommer un nouveau responsable (depuis l'Espace Bureau) avant de pouvoir quitter.`
      );
      return;
    }

    const membreId = item.membres?.[0]?.id;
    if (!membreId) return;

    const label = item.type === "CLUB" ? "quitter le club" : "vous désinscrire de l'événement";
    if (window.confirm(`Êtes-vous sûr de vouloir ${label} « ${item.nom} » ?`)) {
      setActionEnCours(item.id);
      try {
        await del(`/club-evenement-membre/${membreId}`);
        setSucces(
          item.type === "CLUB"
            ? `Vous avez quitté le club « ${item.nom} ».`
            : `Vous êtes désinscrit de « ${item.nom} ».`,
        );
        await chargerDonnees();
      } catch (err) {
        setErreur((err as Error).message || "Impossible de quitter ce club ou événement.");
      } finally {
        setActionEnCours(null);
      }
    }
  };

  const renderCarte = (item: Item, joinable: boolean, index: number) => {
    const estResponsable = item.responsableId === user.id;
    const roleMembre = item.membres?.[0]?.role || "MEMBRE";
    const accesBureau = estResponsable || roleMembre === "BUREAU";
    const dates = [
      formaterDate(item.dateDebut),
      formaterDate(item.dateFin),
    ]
      .filter(Boolean)
      .join(" → ");

    return (
      <article
        key={item.id}
        className={`mc-card ${joinable ? "mc-card--joinable" : ""}`}
        style={{ animationDelay: `${index * 0.04}s` }}
      >
        <div className="mc-card-head">
          <div className="mc-avatar" aria-hidden="true">
            {getInitiales(item.nom)}
          </div>
          <div className="mc-card-head-text">
            <h3 className="mc-card-name" title={item.nom}>
              {item.nom}
            </h3>
            {!joinable &&
              (estResponsable ? (
                <span className="mc-badge mc-badge--responsable">
                  Responsable
                </span>
              ) : roleMembre === "BUREAU" ? (
                <span className="mc-badge mc-badge--bureau">Bureau</span>
              ) : (
                <span className="mc-badge mc-badge--membre">
                  {item.type === "EVENEMENT" ? "Inscrit" : "Membre"}
                </span>
              ))}
          </div>
        </div>

        {item.description && (
          <p className="mc-card-desc">{item.description}</p>
        )}

        {(dates || item.lieu) && (
          <p className="mc-meta">
            {dates}
            {dates && item.lieu ? " · " : ""}
            {item.lieu}
          </p>
        )}

        <div className="mc-card-actions">
          {joinable ? (
            <button
              type="button"
              onClick={() => rejoindre(item)}
              disabled={actionEnCours !== null}
              className="mc-btn mc-btn--primary"
            >
              {actionEnCours === item.id
                ? "Envoi…"
                : item.type === "CLUB"
                  ? "Rejoindre"
                  : "S'inscrire"}
            </button>
          ) : (
            <>
              {item.type === "CLUB" && accesBureau && (
                <>
                  <Link
                    to={`/club/bureau/${item.id}`}
                    className="mc-btn mc-btn--bureau"
                  >
                    Espace Bureau
                  </Link>
                  <Link
                    to={`/club/${item.id}/activites`}
                    className="mc-btn mc-btn--ghost"
                  >
                    Agenda
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => quitter(item)}
                disabled={actionEnCours !== null}
                className="mc-btn mc-btn--danger"
              >
                {item.type === "CLUB" ? "Quitter" : "Se désinscrire"}
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="mc-page">
      <header className="mc-header">
        <h1 className="mc-title">Mes clubs &amp; événements</h1>
        <p className="mc-subtitle">
          Rejoignez un club, inscrivez-vous aux événements et gérez vos
          participations.
        </p>
      </header>

      {erreur && (
        <div className="mc-alert mc-alert--error" role="alert">
          {erreur}
        </div>
      )}
      {succes && (
        <div className="mc-alert mc-alert--success" role="status">
          {succes}
        </div>
      )}

      <section className="mc-section">
        <h2 className="mc-section-title">
          Mes clubs
          {!chargement && mesClubs.length > 0 && (
            <span className="mc-section-count">{mesClubs.length}</span>
          )}
        </h2>
        {chargement ? (
          <div className="mc-loading">
            <span className="mc-spinner" aria-hidden="true" />
            Chargement de vos clubs…
          </div>
        ) : mesClubs.length === 0 ? (
          <div className="mc-empty">
            Vous ne faites partie d'aucun club pour le moment.
          </div>
        ) : (
          <div className="mc-grid">
            {mesClubs.map((club, index) => renderCarte(club, false, index))}
          </div>
        )}
      </section>

      <section className="mc-section">
        <h2 className="mc-section-title">
          Mes événements
          {!chargement && mesEvenements.length > 0 && (
            <span className="mc-section-count">{mesEvenements.length}</span>
          )}
        </h2>
        {chargement ? (
          <div className="mc-loading">
            <span className="mc-spinner" aria-hidden="true" />
            Chargement de vos événements…
          </div>
        ) : mesEvenements.length === 0 ? (
          <div className="mc-empty">
            Vous n'êtes inscrit à aucun événement pour le moment.
          </div>
        ) : (
          <div className="mc-grid">
            {mesEvenements.map((event, index) =>
              renderCarte(event, false, index),
            )}
          </div>
        )}
      </section>

      <section className="mc-section">
        <h2 className="mc-section-title">
          Clubs à rejoindre
          {!chargement && clubsDispo.length > 0 && (
            <span className="mc-section-count">{clubsDispo.length}</span>
          )}
        </h2>
        {chargement ? (
          <div className="mc-loading">
            <span className="mc-spinner" aria-hidden="true" />
            Recherche des clubs disponibles…
          </div>
        ) : clubsDispo.length === 0 ? (
          <div className="mc-empty">
            Aucun autre club n'est disponible pour le moment.
          </div>
        ) : (
          <div className="mc-grid">
            {clubsDispo.map((club, index) => renderCarte(club, true, index))}
          </div>
        )}
      </section>

      <section className="mc-section">
        <h2 className="mc-section-title">
          Événements à rejoindre
          {!chargement && evenementsDispo.length > 0 && (
            <span className="mc-section-count">{evenementsDispo.length}</span>
          )}
        </h2>
        {chargement ? (
          <div className="mc-loading">
            <span className="mc-spinner" aria-hidden="true" />
            Recherche des événements disponibles…
          </div>
        ) : evenementsDispo.length === 0 ? (
          <div className="mc-empty">
            Aucun événement ouvert aux inscriptions pour le moment.
          </div>
        ) : (
          <div className="mc-grid">
            {evenementsDispo.map((event, index) =>
              renderCarte(event, true, index),
            )}
          </div>
        )}
      </section>
    </div>
  );
}
