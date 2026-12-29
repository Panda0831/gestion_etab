import { FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { post } from "../../services/api";
import "./ResetPassword.css";

export default function ReinitialiserMotDePasse() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [nouveauMotDePasse, setNouveauMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError(
        "Lien de réinitialisation manquant ou invalide. Veuillez effectuer une nouvelle demande.",
      );
      return;
    }
    if (nouveauMotDePasse.length < 6) {
      setError("Le nouveau mot de passe doit contenir au moins 6 caractères.");
      return;
    }
    if (nouveauMotDePasse !== confirmation) {
      setError(
        "La confirmation ne correspond pas au nouveau mot de passe.",
      );
      return;
    }

    setLoading(true);
    try {
      const res = await post<
        { token: string; nouveauMotDePasse: string },
        { message: string }
      >(
        "/auth/reinitialiser-mot-de-passe",
        { token, nouveauMotDePasse },
        false,
      );
      setNouveauMotDePasse("");
      setConfirmation("");
      setSuccessMessage(res.message);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de réinitialiser votre mot de passe.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="reset-pwd-page">
      <div className="reset-pwd-card">
        <p className="reset-pwd-eyebrow">Sécurité du compte</p>
        <h1 className="reset-pwd-title">Réinitialiser le mot de passe</h1>
        <p className="reset-pwd-subtitle">
          Choisissez un nouveau mot de passe d’au moins 6 caractères. Ce lien ne
          peut être utilisé qu’une seule fois.
        </p>

        {!token && !successMessage && (
          <div className="reset-pwd-alert error" role="alert">
            Ce lien de réinitialisation est incomplet (aucun jeton fourni).
            Veuillez refaire une demande depuis la page « Mot de passe oublié ».
          </div>
        )}

        {error && (
          <div className="reset-pwd-alert error" role="alert">
            {error}
          </div>
        )}

        {successMessage ? (
          <div className="reset-pwd-result">
            <div className="reset-pwd-alert success" role="status">
              {successMessage}
            </div>
            <Link to="/" className="reset-pwd-btn primary">
              Se connecter
            </Link>
          </div>
        ) : (
          token && (
            <form
              className="reset-pwd-form"
              onSubmit={handleSubmit}
              noValidate
            >
              <div className="reset-pwd-field">
                <label htmlFor="reset-nouveau-mdp">Nouveau mot de passe</label>
                <input
                  id="reset-nouveau-mdp"
                  type={showPassword ? "text" : "password"}
                  value={nouveauMotDePasse}
                  onChange={(e) => setNouveauMotDePasse(e.target.value)}
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>

              <div className="reset-pwd-field">
                <label htmlFor="reset-confirmation-mdp">
                  Confirmer le nouveau mot de passe
                </label>
                <input
                  id="reset-confirmation-mdp"
                  type={showPassword ? "text" : "password"}
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>

              <div className="reset-pwd-actions-row">
                <button
                  type="button"
                  className="reset-pwd-btn ghost"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                >
                  {showPassword
                    ? "Masquer le mot de passe"
                    : "Afficher le mot de passe"}
                </button>
              </div>

              <button
                type="submit"
                className="reset-pwd-btn primary"
                disabled={loading}
              >
                {loading
                  ? "Réinitialisation…"
                  : "Réinitialiser mon mot de passe"}
              </button>

              <div className="reset-pwd-footer-links">
                <Link to="/mot-de-passe-oublie" className="reset-pwd-link">
                  Demander un nouveau lien
                </Link>
                <Link to="/" className="reset-pwd-link">
                  Retour à la connexion
                </Link>
              </div>
            </form>
          )
        )}

        {!token && !successMessage && (
          <div className="reset-pwd-footer-links">
            <Link to="/mot-de-passe-oublie" className="reset-pwd-btn primary">
              Demander un nouveau lien
            </Link>
            <Link to="/" className="reset-pwd-link">
              ← Retour à la connexion
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
