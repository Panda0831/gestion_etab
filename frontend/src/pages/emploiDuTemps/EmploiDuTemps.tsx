import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { User } from "../../types/auth";
import { Classe, Matiere } from "../../types/structure";
import {
  Creneau,
  CreneauPayload,
  JOURS,
  JourSemaine,
} from "../../types/emploiDuTemps";
import {
  UtilisateurRef,
  createCreneau,
  deleteCreneau,
  getClasses,
  getCreneaux,
  getEleveByUser,
  getMatieres,
  getProfesseurs,
  updateCreneau,
} from "../../services/emploiDuTempsService";
import "./EmploiDuTemps.css";

const HOUR_HEIGHT = 64;
const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 18;

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const formatHeure = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const classeLabel = (c: Classe) =>
  c.niveau ? `${c.niveau.nom} — ${c.nom}` : c.nom;

const matiereHue = (id: string): number => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 360;
  }
  return hash;
};

type FormState = {
  classeId: string;
  matiereId: string;
  professeurId: string;
  jour: JourSemaine;
  heureDebut: string;
  heureFin: string;
  salle: string;
};

const emptyForm = (classeId = ""): FormState => ({
  classeId,
  matiereId: "",
  professeurId: "",
  jour: "LUNDI",
  heureDebut: "08:00",
  heureFin: "10:00",
  salle: "",
});

export default function EmploiDuTemps({ user }: { user: User | null }) {
  const role = user?.role;
  const userId = user?.id;
  const canEdit = role === "DIRECTEUR" || role === "SECRETAIRE";

  const [classes, setClasses] = useState<Classe[]>([]);
  const [matieres, setMatieres] = useState<Matiere[]>([]);
  const [professeurs, setProfesseurs] = useState<UtilisateurRef[]>([]);
  const [selectedClasseId, setSelectedClasseId] = useState<string>("");
  const [creneaux, setCreneaux] = useState<Creneau[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Creneau | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadCreneaux = useCallback(
    async (classeId?: string) => {
      if (canEdit) {
        if (!classeId) return [];
        return getCreneaux({ classeId });
      }
      if (role === "PROFESSEUR" && userId) {
        return getCreneaux({ professeurId: userId });
      }
      if (role === "ELEVE" && userId) {
        const eleve = await getEleveByUser(userId);
        if (!eleve?.classeId) return [];
        return getCreneaux({ classeId: eleve.classeId });
      }
      return [];
    },
    [canEdit, role, userId],
  );

  const refresh = useCallback(
    async (classeId = selectedClasseId) => {
      try {
        const items = await loadCreneaux(classeId);
        setCreneaux(items);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Impossible de charger l'emploi du temps.",
        );
      }
    },
    [loadCreneaux, selectedClasseId],
  );

  useEffect(() => {
    let alive = true;
    const init = async () => {
      setLoading(true);
      try {
        const tasks: Promise<unknown>[] = [getMatieres()];
        if (canEdit) {
          tasks.push(getClasses(), getProfesseurs());
        }
        const results = await Promise.all(tasks);
        if (!alive) return;

        if (canEdit) {
          const [m, c, p] = results as [Matiere[], Classe[], UtilisateurRef[]];
          const sortedClasses = [...c].sort(
            (a, b) =>
              b.anneeScolaire.localeCompare(a.anneeScolaire) ||
              a.nom.localeCompare(b.nom),
          );
          setClasses(sortedClasses);
          setMatieres([...m].sort((a, b) => a.nom.localeCompare(b.nom)));
          setProfesseurs(
            [...p].sort(
              (a, b) => a.nom.localeCompare(b.nom) || a.prenom.localeCompare(b.prenom),
            ),
          );
          if (sortedClasses.length > 0) {
            setSelectedClasseId(sortedClasses[0].id);
          }
        } else {
          const [m] = results as [Matiere[]];
          setMatieres([...m].sort((a, b) => a.nom.localeCompare(b.nom)));
          const items = await loadCreneaux();
          if (alive) setCreneaux(items);
        }
      } catch {
        if (alive) setError("Impossible de charger les données de l'emploi du temps.");
      } finally {
        if (alive) setLoading(false);
      }
    };
    void init();
    return () => {
      alive = false;
    };
  }, [loadCreneaux, canEdit]);

  useEffect(() => {
    if (!canEdit || !selectedClasseId) return;
    let alive = true;
    getCreneaux({ classeId: selectedClasseId })
      .then((items) => {
        if (alive) {
          setCreneaux(items);
          setError(null);
        }
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error
              ? err.message
              : "Impossible de charger l'emploi du temps.",
          );
        }
      });
    return () => {
      alive = false;
    };
  }, [canEdit, selectedClasseId]);

  const hourRange = useMemo(() => {
    let start = DEFAULT_START_HOUR;
    let end = DEFAULT_END_HOUR;
    for (const c of creneaux) {
      start = Math.min(start, Math.floor(toMinutes(c.heureDebut) / 60));
      end = Math.max(end, Math.ceil(toMinutes(c.heureFin) / 60));
    }
    return {
      start,
      end,
      hours: Array.from({ length: Math.max(1, end - start) }, (_, i) => start + i),
    };
  }, [creneaux]);

  const selectedClasse = classes.find((c) => c.id === selectedClasseId);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...emptyForm(selectedClasseId),
      matiereId: matieres[0]?.id ?? "",
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (c: Creneau) => {
    setEditing(c);
    setForm({
      classeId: c.classeId,
      matiereId: c.matiereId,
      professeurId: c.professeurId ?? "",
      jour: c.jour,
      heureDebut: c.heureDebut,
      heureFin: c.heureFin,
      salle: c.salle ?? "",
    });
    setFormError(null);
    setFormOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.matiereId) {
      setFormError("Choisissez une matière.");
      return;
    }
    if (toMinutes(form.heureFin) <= toMinutes(form.heureDebut)) {
      setFormError("L'heure de fin doit être après l'heure de début.");
      return;
    }
    if (canEdit && !form.classeId) {
      setFormError("Choisissez une classe.");
      return;
    }

    const payload: CreneauPayload = {
      classeId: canEdit ? form.classeId : (creneaux[0]?.classeId ?? ""),
      matiereId: form.matiereId,
      professeurId: form.professeurId || null,
      jour: form.jour,
      heureDebut: form.heureDebut,
      heureFin: form.heureFin,
      salle: form.salle.trim() || null,
    };

    setSaving(true);
    try {
      if (editing) {
        await updateCreneau(editing.id, payload);
        setNotice("Créneau mis à jour.");
      } else {
        await createCreneau(payload);
        setNotice("Créneau ajouté à l'emploi du temps.");
      }
      setFormOpen(false);
      await refresh(payload.classeId || selectedClasseId);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Échec de l'enregistrement.",
      );
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (c: Creneau) => {
    if (
      !window.confirm(
        `Supprimer ${c.matiere.nom} le ${JOURS.find((j) => j.code === c.jour)?.label.toLowerCase()} de ${c.heureDebut} à ${c.heureFin} ?`,
      )
    ) {
      return;
    }
    try {
      await deleteCreneau(c.id);
      setNotice("Créneau supprimé.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de la suppression.");
    }
  };

  if (!user) {
    return (
      <div className="edt-page">
        <div className="edt-empty">Connectez-vous pour consulter l'emploi du temps.</div>
      </div>
    );
  }

  const contextLabel =
    canEdit && selectedClasse
      ? classeLabel(selectedClasse)
      : role === "PROFESSEUR"
        ? `Planning de ${user.prenom} ${user.nom}`
        : role === "ELEVE"
          ? "Mon planning"
          : "Emploi du temps";

  return (
    <motion.div
      className="edt-page"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <header className="edt-header">
        <div>
          <p className="edt-eyebrow">Semaine Lundi → Samedi</p>
          <h1 className="edt-title">Emploi du temps</h1>
          <p className="edt-subtitle">{contextLabel}</p>
        </div>

        <div className="edt-actions no-print">
          {canEdit && classes.length > 0 && (
            <label className="edt-select-wrap">
              <span className="edt-select-label">Classe</span>
              <select
                className="edt-select"
                value={selectedClasseId}
                onChange={(e) => {
                  setSelectedClasseId(e.target.value);
                  setNotice(null);
                }}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {classeLabel(c)} ({c.anneeScolaire})
                  </option>
                ))}
              </select>
            </label>
          )}
          {canEdit && (
            <button type="button" className="edt-btn edt-btn--primary" onClick={openCreate}>
              + Ajouter un créneau
            </button>
          )}
          <button
            type="button"
            className="edt-btn"
            onClick={() => window.print()}
            title="Imprimer ou enregistrer en PDF"
          >
            Imprimer / PDF
          </button>
        </div>
      </header>

      {notice && (
        <div className="edt-alert edt-alert--success" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="edt-alert edt-alert--error" role="alert">
          {error}
        </div>
      )}

      <AnimatePresence initial={false}>
        {formOpen && canEdit && (
          <motion.form
            key="edt-form"
            className="edt-form no-print"
            onSubmit={onSubmit}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="edt-form-head">
              <h2>{editing ? "Modifier le créneau" : "Nouveau créneau"}</h2>
              <button
                type="button"
                className="edt-btn edt-btn--ghost"
                onClick={() => setFormOpen(false)}
                aria-label="Fermer le formulaire"
              >
                ✕
              </button>
            </div>

            <div className="edt-form-grid">
              <label className="edt-field">
                <span>Classe *</span>
                <select
                  required
                  value={form.classeId}
                  onChange={(e) => setForm({ ...form, classeId: e.target.value })}
                >
                  <option value="">Choisir une classe</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {classeLabel(c)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="edt-field">
                <span>Matière *</span>
                <select
                  required
                  value={form.matiereId}
                  onChange={(e) => setForm({ ...form, matiereId: e.target.value })}
                >
                  <option value="">Choisir une matière</option>
                  {matieres.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nom}{m.code ? ` (${m.code})` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="edt-field">
                <span>Professeur</span>
                <select
                  value={form.professeurId}
                  onChange={(e) => setForm({ ...form, professeurId: e.target.value })}
                >
                  <option value="">Non assigné</option>
                  {professeurs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.prenom} {p.nom}
                    </option>
                  ))}
                </select>
              </label>

              <label className="edt-field">
                <span>Jour *</span>
                <select
                  value={form.jour}
                  onChange={(e) =>
                    setForm({ ...form, jour: e.target.value as JourSemaine })
                  }
                >
                  {JOURS.map((j) => (
                    <option key={j.code} value={j.code}>
                      {j.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="edt-field">
                <span>Début *</span>
                <input
                  type="time"
                  required
                  value={form.heureDebut}
                  onChange={(e) => setForm({ ...form, heureDebut: e.target.value })}
                />
              </label>

              <label className="edt-field">
                <span>Fin *</span>
                <input
                  type="time"
                  required
                  value={form.heureFin}
                  onChange={(e) => setForm({ ...form, heureFin: e.target.value })}
                />
              </label>

              <label className="edt-field">
                <span>Salle</span>
                <input
                  type="text"
                  maxLength={50}
                  placeholder="Ex. Salle 12"
                  value={form.salle}
                  onChange={(e) => setForm({ ...form, salle: e.target.value })}
                />
              </label>
            </div>

            {formError && (
              <p className="edt-alert edt-alert--error" role="alert">
                {formError}
              </p>
            )}

            <div className="edt-form-actions">
              <button
                type="button"
                className="edt-btn"
                onClick={() => setFormOpen(false)}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="edt-btn edt-btn--primary"
                disabled={saving}
              >
                {saving ? "Enregistrement..." : editing ? "Enregistrer" : "Ajouter le créneau"}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {loading ? (
        <div className="edt-empty">Chargement de l'emploi du temps...</div>
      ) : role === "PARENT" ? (
        <div className="edt-empty">
          L'emploi du temps de vos enfants sera disponible ici.
        </div>
      ) : canEdit && classes.length === 0 ? (
        <div className="edt-empty">
          Aucune classe configurée. Créez d'abord une classe depuis le tableau de bord direction.
        </div>
      ) : (
        <div className="edt-grid-scroll">
          <div className="edt-grid" style={{ ["--edt-hours" as string]: hourRange.hours.length }}>
            <div className="edt-corner" />
            {JOURS.map((jour) => (
              <div className="edt-day-head" key={jour.code}>
                {jour.label}
              </div>
            ))}

            <div className="edt-time-axis">
              {hourRange.hours.map((h) => (
                <div
                  key={h}
                  className="edt-hour-label"
                  style={{ height: HOUR_HEIGHT }}
                >
                  {formatHeure(h * 60)}
                </div>
              ))}
            </div>

            {JOURS.map((jour) => {
              const daySlots = creneaux
                .filter((c) => c.jour === jour.code)
                .sort((a, b) => a.heureDebut.localeCompare(b.heureDebut));
              const gridHeight = hourRange.hours.length * HOUR_HEIGHT;

              return (
                <div className="edt-day-col" key={jour.code} style={{ height: gridHeight }}>
                  {hourRange.hours.map((h) => (
                    <div
                      key={h}
                      className="edt-hour-row"
                      style={{ height: HOUR_HEIGHT }}
                    />
                  ))}

                  {daySlots.map((c) => {
                    const start = toMinutes(c.heureDebut) - hourRange.start * 60;
                    const duration = toMinutes(c.heureFin) - toMinutes(c.heureDebut);
                    const hue = matiereHue(c.matiereId);
                    return (
                      <div
                        key={c.id}
                        className="edt-slot"
                        style={{
                          top: (start / 60) * HOUR_HEIGHT + 2,
                          height: Math.max(36, (duration / 60) * HOUR_HEIGHT - 4),
                          ["--slot-accent" as string]: `hsl(${hue} 68% 42%)`,
                          ["--slot-bg" as string]: `hsl(${hue} 78% 96%)`,
                        }}
                      >
                        <div className="edt-slot-time">
                          {c.heureDebut} – {c.heureFin}
                        </div>
                        <div className="edt-slot-matiere">{c.matiere.nom}</div>
                        {c.professeur && (
                          <div className="edt-slot-meta">
                            {c.professeur.prenom} {c.professeur.nom}
                          </div>
                        )}
                        {c.salle && <div className="edt-slot-meta">📍 {c.salle}</div>}
                        {canEdit && (
                          <div className="edt-slot-actions no-print">
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              aria-label={`Modifier ${c.matiere.nom}`}
                              title="Modifier"
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDelete(c)}
                              aria-label={`Supprimer ${c.matiere.nom}`}
                              title="Supprimer"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!loading && creneaux.length === 0 && role !== "PARENT" && (
        <p className="edt-hint no-print">
          {canEdit
            ? "Aucun créneau pour cette classe. Cliquez sur « Ajouter un créneau » pour commencer."
            : "Aucun créneau planifié pour le moment."}
        </p>
      )}
    </motion.div>
  );
}
