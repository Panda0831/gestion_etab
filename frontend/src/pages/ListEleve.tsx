import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { get, post, telechargerFichier, upload } from "../services/api";
import { Eleve } from "../types/auth";
import AlertBanner from "../components/ui/AlertBanner";
import { PaginatedResponse } from "../types/type";
import { Classe } from "../types/structureScolaire";

const container = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05, delayChildren: 0.1 },
  },
};

const row = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
  },
};

const statutColors: Record<string, { color: string; bg: string }> = {
  INSCRIT: { color: "#10b981", bg: "#ecfdf5" },
  EN_ATTENTE: { color: "#f59e0b", bg: "#fffbeb" },
  NON_INSCRIT: { color: "#ef4444", bg: "#fef2f2" },
};

const statutLabels: Record<string, string> = {
  INSCRIT: "Inscrit",
  EN_ATTENTE: "En attente",
  NON_INSCRIT: "Non inscrit",
};

const LIMIT = 6;

interface ErreurLigneImport {
  ligne: number;
  message: string;
}

interface ResultatImportCsv {
  importes: number;
  erreurs: ErreurLigneImport[];
}

function ListeEleves() {
  const [eleves, setEleves] = useState<Eleve[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [classeFilter, setClasseFilter] = useState("");
  const [statutFilter, setStatutFilter] = useState("");
  const [classes, setClasses] = useState<Classe[]>([]);
  const [roleCourant, setRoleCourant] = useState<string | null>(null);
  const [etablissementCourant, setEtablissementCourant] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [validationEnCours, setValidationEnCours] = useState<string | null>(null);

  const [exportEnCours, setExportEnCours] = useState(false);
  const [importEnCours, setImportEnCours] = useState(false);
  const [fichierCsv, setFichierCsv] = useState<File | null>(null);
  const [classeImportId, setClasseImportId] = useState("");
  const [resultatImport, setResultatImport] = useState<ResultatImportCsv | null>(null);
  const [compteurRafraichissement, setCompteurRafraichissement] = useState(0);
  const inputFichierRef = useRef<HTMLInputElement | null>(null);

  const peutValider = roleCourant === "DIRECTEUR" || roleCourant === "SECRETAIRE";

  // Charger le profil courant (rôle + établissement) puis les classes de cet établissement
  useEffect(() => {
    let actif = true;
    const init = async () => {
      let etabId = localStorage.getItem("etablissementId");
      try {
        const profil = await get<{ role?: string; etablissementId?: string }>("/auth/profile", true);
        if (!actif) return;
        setRoleCourant(profil?.role ?? null);
        if (profil?.etablissementId) etabId = profil.etablissementId;
      } catch {
        // Le profil est facultatif pour l'affichage de la liste (requise avec le JWT).
      }
      if (!actif) return;
      setEtablissementCourant(etabId);
    };
    init();
    return () => {
      actif = false;
    };
  }, []);

  useEffect(() => {
    const url = etablissementCourant
      ? `/classe?etablissementId=${encodeURIComponent(etablissementCourant)}`
      : "/classe";
    get<Classe[]>(url, true)
      .then((data) => setClasses(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [etablissementCourant]);

  // Charger les élèves selon page / recherche / filtres
  useEffect(() => {
    const fetchEleves = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(LIMIT),
        });
        if (search) params.append("search", search);
        if (classeFilter) params.append("classeId", classeFilter);
        if (statutFilter) params.append("statutInscription", statutFilter);

        const result = await get<PaginatedResponse<Eleve>>(
          `/eleve?${params.toString()}`,
          true
        );
        setEleves(result.data);
        setTotalPages(result.totalPages);
        setTotal(result.total);
        setError("");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Impossible de charger les élèves."
        );
      } finally {
        setLoading(false);
      }
    };
    fetchEleves();
  }, [page, search, classeFilter, statutFilter, compteurRafraichissement]);

  const formatDate = (dateStr: string | null | undefined) =>
    dateStr
      ? new Date(dateStr).toLocaleDateString("fr-FR", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "—";

  const handleSearch = () => {
    setPage(1);
    setSearch(searchInput);
  };

  const handleValiderInscription = async (eleve: Eleve) => {
    setActionError("");
    setActionSuccess("");

    if (!eleve.classeId) {
      setActionError(
        "Aucune classe n'est affectée à ce dossier. Utilisez l'onglet « Inscriptions » du tableau de bord pour sélectionner une classe avant de valider."
      );
      return;
    }

    setValidationEnCours(eleve.id);
    try {
      const res = await post<{ classeId: string }, Eleve & { message?: string }>(
        `/eleve/${eleve.id}/valider`,
        { classeId: eleve.classeId },
        true
      );
      setEleves((prev) =>
        prev.map((e) =>
          e.id === eleve.id
            ? {
                ...e,
                ...res,
                statutInscription: "INSCRIT",
                classeId: eleve.classeId,
                classe: e.classe,
                motifRefus: null,
              }
            : e
        )
      );
      setTotal((prev) => (statutFilter === "EN_ATTENTE" ? Math.max(0, prev - 1) : prev));
      setActionSuccess(
        res?.matricule
          ? `Inscription validée avec succès. Matricule : ${res.matricule}.`
          : "Inscription validée avec succès."
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Impossible de valider l'inscription."
      );
    } finally {
      setValidationEnCours(null);
    }
  };

  const handleExporterCsv = async () => {
    setActionError("");
    setActionSuccess("");
    setExportEnCours(true);
    try {
      const endpoint = classeFilter
        ? `/eleve/export/csv?classeId=${encodeURIComponent(classeFilter)}`
        : "/eleve/export/csv";
      const { blob, nomFichier } = await telechargerFichier(endpoint, "eleves-tous.csv");
      const urlObjet = URL.createObjectURL(blob);
      const lien = document.createElement("a");
      lien.href = urlObjet;
      lien.download = nomFichier;
      document.body.appendChild(lien);
      lien.click();
      document.body.removeChild(lien);
      URL.revokeObjectURL(urlObjet);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Impossible d'exporter la liste des élèves."
      );
    } finally {
      setExportEnCours(false);
    }
  };

  const handleImporterCsv = async () => {
    setActionError("");
    setActionSuccess("");
    setResultatImport(null);

    if (!fichierCsv) {
      setActionError("Veuillez sélectionner un fichier CSV à importer.");
      return;
    }

    setImportEnCours(true);
    try {
      const formData = new FormData();
      formData.append("file", fichierCsv);
      const endpoint = classeImportId
        ? `/eleve/import/csv?classeId=${encodeURIComponent(classeImportId)}`
        : "/eleve/import/csv";
      const res = await upload<ResultatImportCsv>(endpoint, formData);
      const resultat: ResultatImportCsv = {
        importes: typeof res?.importes === "number" ? res.importes : 0,
        erreurs: Array.isArray(res?.erreurs) ? res.erreurs : [],
      };
      setResultatImport(resultat);
      if (resultat.importes > 0) {
        setPage(1);
        setCompteurRafraichissement((c) => c + 1);
      }
      setFichierCsv(null);
      if (inputFichierRef.current) inputFichierRef.current.value = "";
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Impossible d'importer le fichier CSV."
      );
    } finally {
      setImportEnCours(false);
    }
  };

  return (
    <motion.div
      className="dash-container"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.div
        className="dash-welcome"
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <h1>Élèves</h1>
        <p>Liste des élèves inscrits dans l&apos;établissement.</p>
      </motion.div>

      <motion.div
        className="dash-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, duration: 0.5 }}
        style={{ width: "100%", overflowX: "auto" }}
      >
        <div className="dash-card-header">
          <h3>Liste des élèves</h3>
          <motion.span
            className="dash-card-badge"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.4, type: "spring", stiffness: 400, damping: 15 }}
          >
            {total}
          </motion.span>
        </div>

        {/* Barre de recherche et filtres */}
        <div className="eleves-filters">
          <input
            type="text"
            aria-label="Rechercher un élève" placeholder="Rechercher (nom, prénom, adresse email)..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className="eleves-search-input"
          />
          <button className="btn-search" onClick={handleSearch}>
            Rechercher
          </button>

          <select
            aria-label="Filtrer par classe"
            value={classeFilter}
            onChange={(e) => {
              setPage(1);
              setClasseFilter(e.target.value);
            }}
            className="eleves-filter-select"
          >
            <option value="">Toutes les classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par statut d’inscription"
            value={statutFilter}
            onChange={(e) => {
              setPage(1);
              setStatutFilter(e.target.value);
            }}
            className="eleves-filter-select"
          >
            <option value="">Tous les statuts</option>
            <option value="INSCRIT">Inscrit</option>
            <option value="EN_ATTENTE">En attente</option>
            <option value="NON_INSCRIT">Non inscrit</option>
          </select>
        </div>

        {peutValider && (
          <div
            className="eleves-csv-actions"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "12px",
              marginBottom: "16px",
            }}
          >
            <button
              type="button"
              className="btn-search"
              onClick={handleExporterCsv}
              disabled={exportEnCours}
            >
              {exportEnCours ? "Export en cours…" : "Exporter CSV"}
            </button>

            <input
              ref={inputFichierRef}
              type="file"
              accept=".csv,text/csv"
              aria-label="Fichier CSV à importer"
              onChange={(e) => setFichierCsv(e.target.files?.[0] ?? null)}
            />

            <select
              aria-label="Classe de destination de l'import"
              className="eleves-filter-select"
              value={classeImportId}
              onChange={(e) => setClasseImportId(e.target.value)}
            >
              <option value="">Classe indiquée dans le CSV</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn-search"
              onClick={handleImporterCsv}
              disabled={importEnCours}
            >
              {importEnCours ? "Import en cours…" : "Importer CSV"}
            </button>
          </div>
        )}

        {actionError && <AlertBanner type="error" message={actionError} />}
        {actionSuccess && <AlertBanner type="success" message={actionSuccess} />}
        {resultatImport && resultatImport.importes > 0 && (
          <AlertBanner
            type="success"
            message={`${resultatImport.importes} élève(s) importé(s) avec succès.`}
          />
        )}
        {resultatImport && resultatImport.erreurs.length > 0 && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: "24px" }}>
            <strong>
              {resultatImport.erreurs.length} ligne(s) n&apos;ont pas pu être importées :
            </strong>
            <ul style={{ marginTop: "8px", paddingLeft: "20px" }}>
              {resultatImport.erreurs.map((e) => (
                <li key={e.ligne}>{`Ligne ${e.ligne} : ${e.message}`}</li>
              ))}
            </ul>
          </div>
        )}

        {loading ? (
          <div className="dash-empty">
            <motion.div
              className="dash-spinner"
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
            />
            <span>Chargement...</span>
          </div>
        ) : error ? (
          <div className="dash-empty">
            <span>{error}</span>
          </div>
        ) : eleves.length === 0 ? (
          <div className="dash-empty">
            <span>Aucun élève trouvé</span>
          </div>
        ) : (
          <>
            <table className="eleves-table">
              <thead>
                <tr>
                  <th>Élève</th>
                  <th>Matricule</th>
                  <th>Classe</th>
                  <th>Date de naissance</th>
                  <th>Lieu de naissance</th>
                  <th>Sexe</th>
                  <th>Statut</th>
                  <th>Action</th>
                </tr>
              </thead>
              <motion.tbody variants={container} initial="hidden" animate="visible">
                {eleves.map((eleve) => {
                  const statut =
                    statutColors[eleve.statutInscription] || statutColors.EN_ATTENTE;
                  return (
                    <motion.tr
                      key={eleve.id}
                      variants={row}
                      whileHover={{ backgroundColor: "#f8fafc" }}
                    >
                      <td>
                        <div className="eleve-cell-name">
                          <span className="eleve-avatar">
                            {eleve.utilisateur?.prenom?.[0]}
                            {eleve.utilisateur?.nom?.[0]}
                          </span>
                          <div>
                            <div className="eleve-nom">
                              {eleve.utilisateur?.prenom} {eleve.utilisateur?.nom}
                            </div>
                            <div className="eleve-email">{eleve.utilisateur?.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>{eleve.matricule}</td>
                      <td>{eleve.classe?.nom ?? "—"}</td>
                      <td>{formatDate(eleve.dateNaissance)}</td>
                      <td>{eleve.lieuNaissance || "—"}</td>
                      <td>{eleve.sexe === "M" ? "Masculin" : eleve.sexe === "F" ? "Féminin" : "—"}</td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span
                            className="eleve-statut-badge"
                            style={{ color: statut.color, backgroundColor: statut.bg }}
                          >
                            {statutLabels[eleve.statutInscription] || eleve.statutInscription}
                          </span>
                        </div>
                        {eleve.statutInscription === "NON_INSCRIT" && eleve.motifRefus && (
                          <div className="eleve-email" style={{ marginTop: "4px" }}>
                            Motif : {eleve.motifRefus}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          {peutValider && eleve.statutInscription === "EN_ATTENTE" ? (
                            <button
                              className="btn-valider-inscription"
                              disabled={validationEnCours === eleve.id}
                              onClick={() => handleValiderInscription(eleve)}
                            >
                              {validationEnCours === eleve.id
                                ? "Validation…"
                                : "Valider Inscription"}
                            </button>
                          ) : (
                            <span>—</span>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
              </motion.tbody>
            </table>

            <div className="pagination">
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Précédent
              </button>
              <span>
                Page {page} / {totalPages}
              </span>
              <button
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Suivant
              </button>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

export default ListeEleves;