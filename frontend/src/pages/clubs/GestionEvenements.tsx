import { useCallback, useEffect, useMemo, useState } from "react";
import { get, patch, post } from "../../services/api";
import { User } from "../../types/auth";
import "./GestionClubs.css";
import "./GestionEvenements.css";

type Statut = "EN_PREPARATION" | "VALIDE" | "ANNULE";

interface Utilisateur {
  id: string;
  nom: string;
  prenom: string;
  role: string;
  email?: string;
}

interface Organisateur {
  id: string;
  role?: string | null;
  utilisateur: Utilisateur;
}

interface Evenement {
  id: string;
  nom: string;
  description?: string | null;
  dateDebut?: string | null;
  dateFin?: string | null;
  lieu?: string | null;
  budgetEstime?: number | string | null;
  statut: Statut;
  responsableId: string | null;
  responsable?: Utilisateur | null;
  organisateurs: Organisateur[];
}

const nomComplet = (u?: Utilisateur | null) =>
  u ? `${u.prenom} ${u.nom}`.trim() : "—";

const formaterDate = (iso?: string | null) => {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("fr-FR", {
        dateStyle: "medium",
        timeStyle: "short",
      });
};

const formaterBudget = (valeur?: number | string | null) => {
  if (valeur === null || valeur === undefined || valeur === "") return "—";
  const nombre = Number(valeur);
  return Number.isNaN(nombre)
    ? String(valeur)
    : new Intl.NumberFormat("fr-FR", {
        maximumFractionDigits: 2,
      }).format(nombre);
};

export default function GestionEvenements({ user }: { user: User | null }) {
  const [utilisateurs, setUtilisateurs] = useState<Utilisateur[]>([]);
  const [evenements, setEvenements] = useState<Evenement[]>([]);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const [nom, setNom] = useState("");
  const [description, setDescription] = useState("");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");
  const [lieu, setLieu] = useState("");
  const [budgetEstime, setBudgetEstime] = useState("");
  const [responsableId, setResponsableId] = useState("");
  const [statut, setStatut] = useState<"EN_PREPARATION" | "VALIDE">(
    "EN_PREPARATION",
  );
  const [organisateurs, setOrganisateurs] = useState<Record<string, string>>({});
  const [recherche, setRecherche] = useState("");
  const [saving, setSaving] = useState(false);
  const [statutActionId, setStatutActionId] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setLoading(true);
    setErreur(null);
    try {
      const [users, liste] = await Promise.all([
        get<Utilisateur[]>("/communication/destinataires"),
        get<Evenement[]>("/club-evenement?type=EVENEMENT"),
      ]);
      setUtilisateurs(users);
      setEvenements(liste);
      setResponsableId((prev) => prev || user?.id || users[0]?.id || "");
    } catch {
      setErreur("Impossible de charger les événements et les utilisateurs.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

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

  const basculerOrganisateur = (id: string) => {
    setOrganisateurs((prev) => {
      const suivant = { ...prev };
      if (id in suivant) {
        delete suivant[id];
      } else {
        suivant[id] = "ORGANISATEUR";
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
      await post("/club-evenement/evenement", {
        nom: nom.trim(),
        description: description.trim() || undefined,
        dateDebut: new Date(dateDebut).toISOString(),
        dateFin: new Date(dateFin).toISOString(),
        lieu: lieu.trim() || undefined,
        budgetEstime:
          budgetEstime.trim() === "" ? undefined : Number(budgetEstime),
        responsableId,
        statut,
        organisateurs: Object.entries(organisateurs).map(
          ([utilisateurId, role]) => ({
            utilisateurId,
            role: role.trim() || "ORGANISATEUR",
          }),
        ),
      });
      setSucces("Événement créé avec ses organisateurs.");
      setNom("");
      setDescription("");
      setDateDebut("");
      setDateFin("");
      setLieu("");
      setBudgetEstime("");
      setOrganisateurs({});
      setRecherche("");
      await charger();
    } catch (err) {
      setErreur((err as Error).message || "Échec de la création de l’événement.");
    } finally {
      setSaving(false);
    }
  };

  const changerStatut = async (event: Evenement, statut: "VALIDE" | "ANNULE") => {
    setStatutActionId(event.id);
    setErreur(null);
    setSucces(null);
    try {
      await patch(`/club-evenement/${event.id}/statut`, { statut });
      setSucces(
        statut === "VALIDE"
          ? `Événement « ${event.nom} » validé.`
          : `Événement « ${event.nom} » annulé.`,
      );
      await charger();
    } catch (err) {
      setErreur((err as Error).message || "Échec de la mise à jour du statut.");
    } finally {
      setStatutActionId(null);
    }
  };

  return (
    <div className="gc-page">
      <header className="gc-header">
        <div>
          <p className="gc-eyebrow">Vie scolaire</p>
          <h1 className="gc-title">Événements</h1>
          <p className="gc-subtitle">
            Planifiez un événement avec ses dates, son lieu, son budget estimé et
            ses organisateurs.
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
        <h2 className="gc-card-title">Nouvel événement</h2>
        <form onSubmit={soumettre} className="gc-form">
          <div className="gc-row">
            <label className="gc-field">
              <span>Nom de l’événement *</span>
              <input
                required
                maxLength={255}
                placeholder="Ex. Journée sportive"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
              />
            </label>
            <label className="gc-field">
              <span>Responsable *</span>
              <select
                value={responsableId}
                onChange={(e) => {
                  setResponsableId(e.target.value);
                  setOrganisateurs((prev) => {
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
                <option value="EN_PREPARATION">En préparation</option>
                <option value="VALIDE">Validé</option>
              </select>
            </label>
          </div>

          <div className="ge-grid">
            <label className="gc-field">
              <span>Début *</span>
              <input
                type="datetime-local"
                required
                value={dateDebut}
                onChange={(e) => setDateDebut(e.target.value)}
              />
            </label>
            <label className="gc-field">
              <span>Fin *</span>
              <input
                type="datetime-local"
                required
                min={dateDebut || undefined}
                value={dateFin}
                onChange={(e) => setDateFin(e.target.value)}
              />
            </label>
            <label className="gc-field">
              <span>Lieu</span>
              <input
                maxLength={255}
                placeholder="Ex. Gymnase, cour…"
                value={lieu}
                onChange={(e) => setLieu(e.target.value)}
              />
            </label>
            <label className="gc-field">
              <span>Budget estimé</span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0,00"
                value={budgetEstime}
                onChange={(e) => setBudgetEstime(e.target.value)}
              />
            </label>
          </div>

          <label className="gc-field">
            <span>Description</span>
            <textarea
              rows={3}
              placeholder="Programme, public visé, modalités…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <div className="gc-members-block">
            <div className="gc-members-head">
              <span>Organisateurs</span>
              <input
                type="search"
                aria-label="Rechercher un utilisateur à ajouter comme organisateur" placeholder="Rechercher un utilisateur…"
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
                  const role = organisateurs[u.id];
                  return (
                    <li key={u.id} className="gc-user-item">
                      <label className="gc-user-check">
                        <input
                          type="checkbox"
                          checked={role !== undefined}
                          onChange={() => basculerOrganisateur(u.id)}
                        />
                        <span className="gc-user-name">{nomComplet(u)}</span>
                        <span className="gc-user-role">{u.role}</span>
                      </label>
                      {role !== undefined && (
                        <input
                          className="ge-role-input"
                          aria-label={`Rôle d'organisateur de ${nomComplet(u)}`}
                          maxLength={100}
                          value={role}
                          onChange={(e) =>
                            setOrganisateurs((prev) => ({
                              ...prev,
                              [u.id]: e.target.value,
                            }))
                          }
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="gc-hint">
              Le responsable est automatiquement enregistré comme « RESPONSABLE ».
              {Object.keys(organisateurs).length > 0 &&
                ` ${Object.keys(organisateurs).length} organisateur(s) sélectionné(s).`}
            </p>
          </div>

          <div className="gc-actions">
            <button
              type="submit"
              className="gc-btn gc-btn--primary"
              disabled={saving || loading}
            >
              {saving ? "Création…" : "Créer l’événement"}
            </button>
          </div>
        </form>
      </section>

      <section className="gc-card">
        <h2 className="gc-card-title">
          Événements prévus <span className="gc-count">{evenements.length}</span>
        </h2>
        {loading ? (
          <p className="gc-hint">Chargement…</p>
        ) : evenements.length === 0 ? (
          <p className="gc-hint">Aucun événement pour le moment.</p>
        ) : (
          <ul className="gc-clubs">
            {evenements.map((event) => (
              <li key={event.id} className="gc-club">
                <div className="gc-club-head">
                  <div>
                    <h3 className="gc-club-name">{event.nom}</h3>
                    <p className="gc-club-meta">
                      {formaterDate(event.dateDebut)} →{" "}
                      {formaterDate(event.dateFin)}
                      {event.lieu ? ` · ${event.lieu}` : ""}
                    </p>
                  </div>
                  <span
                    className={`gc-badge gc-badge--${event.statut.toLowerCase()}`}
                  >
                    {event.statut}
                  </span>
                </div>
                {event.description && (
                  <p className="gc-club-desc">{event.description}</p>
                )}
                <p className="ge-meta">
                  Responsable : {nomComplet(event.responsable)} · Budget estimé :{" "}
                  {formaterBudget(event.budgetEstime)}
                </p>
                <div className="gc-club-members">
                  {event.organisateurs.map((o) => (
                    <span key={o.id} className="gc-member">
                      {nomComplet(o.utilisateur)}
                      <span className="gc-role gc-role--bureau">
                        {o.role || "ORGANISATEUR"}
                      </span>
                    </span>
                  ))}
                </div>
                {user?.role === "DIRECTEUR" && event.statut !== "ANNULE" && (
                  <div className="ge-actions">
                    {event.statut === "EN_PREPARATION" && (
                      <button
                        type="button"
                        className="gc-btn gc-btn--success"
                        disabled={statutActionId !== null}
                        onClick={() => changerStatut(event, "VALIDE")}
                      >
                        {statutActionId === event.id ? "Mise à jour…" : "Valider"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="gc-btn gc-btn--danger"
                      disabled={statutActionId !== null}
                      onClick={() => changerStatut(event, "ANNULE")}
                    >
                      Annuler
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
