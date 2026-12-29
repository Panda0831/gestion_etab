import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { post } from "../../services/api";
import "./ResetPassword.css";

interface ReponseOubli {
  message: string;
  lienReinitialisation?: string;
}

export default function MotDePasseOublie() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultat, setResultat] = useState<ReponseOubli | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResultat(null);

    const emailNettoye = email.trim();
    if (!emailNettoye) {
      setError("Veuillez saisir votre adresse email.");
      return;
    }

    setLoading(true);
    try {
      const res = await post<{ email: string }, ReponseOubli>(
        "/auth/mot-de-passe-oublie",
        { email: emailNettoye },
        false,
      );
      setResultat(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de traiter votre demande pour le moment.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="reset-pwd-page">
      <div className="reset-pwd-card">
        <p className="reset-pwd-eyebrow">Sécurité du compte</p>
        <h1 className="reset-pwd-title">Mot de passe oublié ?</h1>
        <p className="reset-pwd-subtitle">
          Saisissez l’adresse email associée à votre compte. Si un compte actif
          correspond, vous recevrez un lien de réinitialisation valable 30 minutes.
        </p>

        {error && (
          <div className="reset-pwd-alert error" role="alert">
            {error}
          </div>
        )}

        {resultat ? (
          <div className="reset-pwd-result">
            <div className="reset-pwd-alert success" role="status">
              {resultat.message}
            </div>

            {resultat.lienReinitialisation && (
              <div className="reset-pwd-dev-box" data-testid="lien-dev-box">
                <p className="reset-pwd-dev-title">
                  Mode développement (service email non configuré)
                </p>
                <p className="reset-pwd-dev-desc">
                  En développement local sans serveur SMTP, le lien de
                  réinitialisation est affiché directement ici :
                </p>
                <a
                  className="reset-pwd-dev-link"
                  href={resultat.lienReinitialisation}
                >
                  Ouvrir le lien de réinitialisation
                </a>
              </div>
            )}

            <Link to="/" className="reset-pwd-btn primary">
              Retour à la connexion
            </Link>
          </div>
        ) : (
          <form className="reset-pwd-form" onSubmit={handleSubmit} noValidate>
            <div className="reset-pwd-field">
              <label htmlFor="reset-email">Adresse email</label>
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom.nom@ecole.mg"
                autoComplete="email"
                required
              />
            </div>

            <button
              type="submit"
              className="reset-pwd-btn primary"
              disabled={loading}
            >
              {loading
                ? "Envoi en cours…"
                : "Envoyer le lien de réinitialisation"}
            </button>

            <div className="reset-pwd-footer-links">
              <Link to="/" className="reset-pwd-link">
                ← Retour à la connexion
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
