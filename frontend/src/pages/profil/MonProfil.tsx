import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { User } from "../../types/auth";
import { get, patch } from "../../services/api";
import "./MonProfil.css";

interface ProfilDetaille {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  telephone?: string | null;
  role: User["role"];
  actif?: boolean;
  etablissement?: { id: string; nom: string } | string;
}

interface MonProfilProps {
  user: User;
  onProfileUpdated?: (user: User) => void;
}

export default function MonProfil({ user, onProfileUpdated }: MonProfilProps) {
  const etabInitial =
    user.etablissement && typeof user.etablissement === "object"
      ? user.etablissement.nom
      : "";

  const [nom, setNom] = useState(user.nom);
  const [prenom, setPrenom] = useState(user.prenom);
  const [telephone, setTelephone] = useState("");
  const [etabNom, setEtabNom] = useState(etabInitial);
  const [profilSaving, setProfilSaving] = useState(false);
  const [profilError, setProfilError] = useState<string | null>(null);
  const [profilSuccess, setProfilSuccess] = useState<string | null>(null);

  const [motDePasseActuel, setMotDePasseActuel] = useState("");
  const [nouveauMotDePasse, setNouveauMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [mdpSaving, setMdpSaving] = useState(false);
  const [mdpError, setMdpError] = useState<string | null>(null);
  const [mdpSuccess, setMdpSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    get<ProfilDetaille>("/auth/profile")
      .then((data) => {
        if (cancelled || !data) return;
        setNom(data.nom ?? "");
        setPrenom(data.prenom ?? "");
        setTelephone(data.telephone ?? "");
        if (data.etablissement && typeof data.etablissement === "object") {
          setEtabNom(data.etablissement.nom);
        }
      })
      .catch(() => {
        // Les valeurs déjà connues de la session restent affichées.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmitProfil = async (e: FormEvent) => {
    e.preventDefault();
    setProfilError(null);
    setProfilSuccess(null);

    const nomNettoye = nom.trim();
    const prenomNettoye = prenom.trim();
    if (!nomNettoye) {
      setProfilError("Le nom ne doit pas être vide.");
      return;
    }
    if (!prenomNettoye) {
      setProfilError("Le prénom ne doit pas être vide.");
      return;
    }

    setProfilSaving(true);
    try {
      const updated = await patch<
        { nom: string; prenom: string; telephone: string },
        ProfilDetaille
      >("/auth/profile", {
        nom: nomNettoye,
        prenom: prenomNettoye,
        telephone: telephone.trim(),
      });

      setNom(updated.nom);
      setPrenom(updated.prenom);
      setTelephone(updated.telephone ?? "");
      setProfilSuccess("Vos informations personnelles ont été mises à jour.");
      onProfileUpdated?.({
        ...user,
        nom: updated.nom,
        prenom: updated.prenom,
        email: updated.email ?? user.email,
      });
    } catch (err) {
      setProfilError(
        err instanceof Error
          ? err.message
          : "Impossible de mettre à jour vos informations."
      );
    } finally {
      setProfilSaving(false);
    }
  };

  const handleSubmitMdp = async (e: FormEvent) => {
    e.preventDefault();
    setMdpError(null);
    setMdpSuccess(null);

    if (!motDePasseActuel) {
      setMdpError("Veuillez saisir votre mot de passe actuel.");
      return;
    }
    if (nouveauMotDePasse.length < 6) {
      setMdpError(
        "Le nouveau mot de passe doit contenir au moins 6 caractères."
      );
      return;
    }
    if (nouveauMotDePasse !== confirmation) {
      setMdpError(
        "La confirmation ne correspond pas au nouveau mot de passe."
      );
      return;
    }

    setMdpSaving(true);
    try {
      await patch<
        { motDePasseActuel: string; nouveauMotDePasse: string },
        { message: string }
      >("/auth/password", {
        motDePasseActuel,
        nouveauMotDePasse,
      });

      setMotDePasseActuel("");
      setNouveauMotDePasse("");
      setConfirmation("");
      setMdpSuccess("Votre mot de passe a été modifié avec succès.");
    } catch (err) {
      setMdpError(
        err instanceof Error
          ? err.message
          : "Impossible de modifier votre mot de passe."
      );
    } finally {
      setMdpSaving(false);
    }
  };

  const typeChampMdp = showPasswords ? "text" : "password";

  return (
    <div className="profil-page">
      <div className="profil-topbar">
        <Link to="/" className="profil-back-link">
          ← {user.role === "DIRECTEUR" ? "Retour au tableau de bord" : "Retour à l’accueil"}
        </Link>
        {etabNom && <span className="profil-etab-pill">{etabNom}</span>}
      </div>

      <header className="profil-header">
        <p className="profil-eyebrow">Espace personnel</p>
        <h1>Mon profil</h1>
        <p className="profil-subtitle">
          Gérez vos informations personnelles et la sécurité de votre compte.
        </p>
      </header>

      <div className="profil-grid">
        <section className="profil-card" aria-labelledby="profil-infos-titre">
          <div className="profil-card-header">
            <div className="profil-avatar" aria-hidden="true">
              {prenom.charAt(0)}
              {nom.charAt(0)}
            </div>
            <div>
              <h2 id="profil-infos-titre">Informations personnelles</h2>
              <p className="profil-card-desc">
                Mettez à jour votre nom, prénom et numéro de téléphone.
              </p>
            </div>
          </div>

          {profilError && (
            <div className="profil-alert error" role="alert">
              {profilError}
            </div>
          )}
          {profilSuccess && (
            <div className="profil-alert success" role="status">
              {profilSuccess}
            </div>
          )}

          <form className="profil-form" onSubmit={handleSubmitProfil} noValidate>
            <div className="profil-field">
              <label htmlFor="profil-email">Adresse email</label>
              <input
                id="profil-email"
                type="email"
                value={user.email}
                readOnly
                disabled
              />
            </div>

            <div className="profil-field">
              <label htmlFor="profil-role">Rôle</label>
              <input
                id="profil-role"
                type="text"
                value={user.role}
                readOnly
                disabled
              />
            </div>
            <p className="profil-note">
              L’adresse email, le rôle et l’établissement ne peuvent pas être modifiés depuis cette page.
            </p>

            <div className="profil-field">
              <label htmlFor="profil-nom">Nom</label>
              <input
                id="profil-nom"
                type="text"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                maxLength={100}
                autoComplete="family-name"
                required
              />
            </div>

            <div className="profil-field">
              <label htmlFor="profil-prenom">Prénom</label>
              <input
                id="profil-prenom"
                type="text"
                value={prenom}
                onChange={(e) => setPrenom(e.target.value)}
                maxLength={100}
                autoComplete="given-name"
                required
              />
            </div>

            <div className="profil-field">
              <label htmlFor="profil-telephone">Téléphone</label>
              <input
                id="profil-telephone"
                type="tel"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                maxLength={30}
                placeholder="+261 34 00 000 00"
                autoComplete="tel"
              />
            </div>

            <button
              type="submit"
              className="profil-btn primary"
              disabled={profilSaving}
            >
              {profilSaving
                ? "Enregistrement…"
                : "Enregistrer les modifications"}
            </button>
          </form>
        </section>

        <section className="profil-card" aria-labelledby="profil-mdp-titre">
          <div className="profil-card-header">
            <div>
              <h2 id="profil-mdp-titre">Changer de mot de passe</h2>
              <p className="profil-card-desc">
                Choisissez un nouveau mot de passe d’au moins 6 caractères.
              </p>
            </div>
          </div>

          {mdpError && (
            <div className="profil-alert error" role="alert">
              {mdpError}
            </div>
          )}
          {mdpSuccess && (
            <div className="profil-alert success" role="status">
              {mdpSuccess}
            </div>
          )}

          <form className="profil-form" onSubmit={handleSubmitMdp} noValidate>
            <div className="profil-field">
              <label htmlFor="profil-mdp-actuel">Mot de passe actuel</label>
              <input
                id="profil-mdp-actuel"
                type={typeChampMdp}
                value={motDePasseActuel}
                onChange={(e) => setMotDePasseActuel(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            <div className="profil-field">
              <label htmlFor="profil-mdp-nouveau">Nouveau mot de passe</label>
              <input
                id="profil-mdp-nouveau"
                type={typeChampMdp}
                value={nouveauMotDePasse}
                onChange={(e) => setNouveauMotDePasse(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>

            <div className="profil-field">
              <label htmlFor="profil-mdp-confirmation">
                Confirmer le nouveau mot de passe
              </label>
              <input
                id="profil-mdp-confirmation"
                type={typeChampMdp}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>

            <div className="profil-actions-row">
              <button
                type="button"
                className="profil-btn ghost"
                onClick={() => setShowPasswords((prev) => !prev)}
                aria-pressed={showPasswords}
              >
                {showPasswords
                  ? "Masquer les mots de passe"
                  : "Afficher les mots de passe"}
              </button>
            </div>

            <p className="profil-note">
              Après le changement, votre session actuelle reste active. Utilisez le nouveau mot de passe lors de votre prochaine connexion.
            </p>

            <button
              type="submit"
              className="profil-btn primary"
              disabled={mdpSaving}
            >
              {mdpSaving ? "Modification…" : "Modifier le mot de passe"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
