import { useCallback, useEffect, useMemo, useState } from "react";
import { get, patch, post } from "../../services/api";
import "./GestionClubs.css";

type Role = "MEMBRE" | "BUREAU";
type Statut = "EN_PREPARATION" | "VALIDE" | "ANNULE";

interface Utilisateur {
  id: string;
  nom: string;
  prenom: string;
  role: string;
  email?: string;
}

interface Membre {
  id: string;
  role: Role;
  utilisateur: Utilisateur;
}

interface Club {
  id: string;
  nom: string;
  description?: string | null;
  statut: Statut;
  responsableId: string | null;
  responsable?: Utilisateur | null;
  membres: Membre[];
}

const nomComplet = (u?: Utilisateur | null) =>
  u ? `${u.prenom} ${u.nom}`.trim() : "—";

export default function GestionClubs() {
  const [utilisateurs, setUtilisateurs] = useState<Utilisateur[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const [nom, setNom] = useState("");
  const [description, setDescription] = useState("");
  const [responsableId, setResponsableId] = useState("");
  const [statut, setStatut] = useState<"EN_PREPARATION" | "VALIDE">("VALIDE");
  const [membres, setMembres] = useState<Record<string, Role>>({});
  const [recherche, setRecherche] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setLoading(true);
    setErreur(null);
    try {
      const [users, liste] = await Promise.all([
        get<Utilisateur[]>("/communication/destinataires"),
        get<Club[]>("/club-evenement?type=CLUB"),
      ]);
      setUtilisateurs(users);
      setClubs(liste);
      setResponsableId((prev) => prev || users[0]?.id || "");
    } catch {
      setErreur("Impossible de charger les clubs et les utilisateurs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const selectionables = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return utilisateurs.filter(
      (u) =>
        u.id !== responsableId &&
        (!q ||
          `${u.prenom} ${u.nom} ${u.email ?? ""} ${u.role}`
            .toLowerCase()
            .includes(q)),
    );
  }, [utilisateurs, responsableId, recherche]);

  const basculerMembre = (id: string, role: Role) => {
    setMembres((prev) => {
      const suivant = { ...prev };
      if (suivant[id] === role) {
        delete suivant[id];
      } else {
        suivant[id] = role;
      }
      return suivant;
    });
  };

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!responsableId) {
      setErreur("Sélectionnez un responsable.");
      return;
    }
    setSaving(true);
    setErreur(null);
    setSucces(null);
    try {
      await post("/club-evenement", {
        nom: nom.trim(),
        description: description.trim() || undefined,
        responsableId,
        statut,
        membres: Object.entries(membres).map(([utilisateurId, role]) => ({
          utilisateurId,
          role,
        })),
      });
      setSucces("Club créé avec son responsable et ses membres.");
      setNom("");
      setDescription("");
      setMembres({});
      setRecherche("");
      await charger();
    } catch (err) {
      setErreur((err as Error).message || "Échec de la création du club.");
    } finally {
      setSaving(false);
    }
  };

  const changerRole = async (adhesion: Membre, clubId: string) => {
    const nouveau: Role = adhesion.role === "BUREAU" ? "MEMBRE" : "BUREAU";
    setBusyId(adhesion.id);
    setErreur(null);
    try {
      await patch(`/club-evenement-membre/${adhesion.id}`, { role: nouveau });
      setClubs((prev) =>
        prev.map((c) =>
          c.id === clubId
            ? {
                ...c,
                membres: c.membres.map((m) =>
                  m.id === adhesion.id ? { ...m, role: nouveau } : m,
                ),
              }
            : c,
        ),
      );
    } catch (err) {
      setErreur((err as Error).message || "Impossible de changer le rôle.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="gc-page">
      <header className="gc-header">
        <div>
          <p className="gc-eyebrow">Vie scolaire</p>
          <h1 className="gc-title">Clubs &amp; membres</h1>
          <p className="gc-subtitle">
            Créez un club avec son responsable, sa description et ses membres
            (MEMBRE / BUREAU).
          </p>
        </div>
      </header>

      {erreur && (
        <div className="gc-alert gc-alert--error" role="alert">
          {erreur}
        </div>
      )}
      {succes && (
        <div className="gc-alert gc-alert--success" role="status">
          {succes}
        </div>
      )}

      <section className="gc-card">
        <h2 className="gc-card-title">Nouveau club</h2>
        <form onSubmit={soumettre} className="gc-form">
          <div className="gc-row">
            <label className="gc-field">
              <span>Nom du club *</span>
              <input
                required
                maxLength={255}
                placeholder="Ex. Club de robotique"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
              />
            </label>
            <label className="gc-field gc-field--narrow">
              <span>Responsable *</span>
              <select
                value={responsableId}
                onChange={(e) => {
                  setResponsableId(e.target.value);
                  setMembres((prev) => {
                    const suivant = { ...prev };
                    delete suivant[e.target.value];
                    return suivant;
                  });
                }}
              >
                {utilisateurs.map((u) => (
                  <option key={u.id} value={u.id}>
                    {nomComplet(u)} · {u.role}
                  </option>
                ))}
              </select>
            </label>
            <label className="gc-field gc-field--small">
              <span>Statut</span>
              <select
                value={statut}
                onChange={(e) =>
                  setStatut(e.target.value as "EN_PREPARATION" | "VALIDE")
                }
              >
                <option value="VALIDE">Validé</option>
                <option value="EN_PREPARATION">En préparation</option>
              </select>
            </label>
          </div>

          <label className="gc-field">
            <span>Description</span>
            <textarea
              rows={3}
              placeholder="Présentez les objectifs et les activités du club…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <div className="gc-members-block">
            <div className="gc-members-head">
              <span>Membres initiaux</span>
              <input
                type="search"
                aria-label="Rechercher un utilisateur à ajouter comme membre" placeholder="Rechercher un utilisateur…"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                className="gc-search"
              />
            </div>
            {loading ? (
              <p className="gc-hint">Chargement…</p>
            ) : selectionables.length === 0 ? (
              <p className="gc-hint">Aucun autre utilisateur disponible.</p>
            ) : (
              <ul className="gc-users">
                {selectionables.map((u) => {
                  const role = membres[u.id];
                  return (
                    <li key={u.id} className="gc-user-item">
                      <label className="gc-user-check">
                        <input
                          type="checkbox"
                          checked={Boolean(role)}
                          onChange={() => basculerMembre(u.id, "MEMBRE")}
                        />
                        <span className="gc-user-name">{nomComplet(u)}</span>
                        <span className="gc-user-role">{u.role}</span>
                      </label>
                      {role && (
                        <select
                          aria-label={`Rôle de ${nomComplet(u)}`}
                          value={role}
                          onChange={(e) =>
                            setMembres((prev) => ({
                              ...prev,
                              [u.id]: e.target.value as Role,
                            }))
                          }
                        >
                          <option value="MEMBRE">MEMBRE</option>
                          <option value="BUREAU">BUREAU</option>
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="gc-hint">
              Le responsable est automatiquement membre du BUREAU.
              {Object.keys(membres).length > 0 &&
                ` ${Object.keys(membres).length} membre(s) sélectionné(s).`}
            </p>
          </div>

          <div className="gc-actions">
            <button
              type="submit"
              className="gc-btn gc-btn--primary"
              disabled={saving || loading}
            >
              {saving ? "Création…" : "Créer le club"}
            </button>
          </div>
        </form>
      </section>

      <section className="gc-card">
        <h2 className="gc-card-title">
          Clubs existants <span className="gc-count">{clubs.length}</span>
        </h2>
        {loading ? (
          <p className="gc-hint">Chargement…</p>
        ) : clubs.length === 0 ? (
          <p className="gc-hint">Aucun club pour le moment.</p>
        ) : (
          <ul className="gc-clubs">
            {clubs.map((club) => (
              <li key={club.id} className="gc-club">
                <div className="gc-club-head">
                  <div>
                    <h3 className="gc-club-name">{club.nom}</h3>
                    <p className="gc-club-meta">
                      Responsable : {nomComplet(club.responsable)}
                    </p>
                  </div>
                  <span className={`gc-badge gc-badge--${club.statut.toLowerCase()}`}>
                    {club.statut}
                  </span>
                </div>
                {club.description && (
                  <p className="gc-club-desc">{club.description}</p>
                )}
                <div className="gc-club-members">
                  {club.membres.map((m) => (
                    <span key={m.id} className="gc-member">
                      {nomComplet(m.utilisateur)}
                      <button
                        type="button"
                        className={`gc-role gc-role--${m.role.toLowerCase()}`}
                        disabled={
                          busyId === m.id || m.utilisateur.id === club.responsableId
                        }
                        title="Changer le rôle"
                        onClick={() => changerRole(m, club.id)}
                      >
                        {m.role}
                      </button>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
