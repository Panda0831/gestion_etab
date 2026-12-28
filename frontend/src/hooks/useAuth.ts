import { useState, useEffect } from "react";
import { Etablissement, LoginPayload, RegisterPayload } from "../types/auth";
import {
  erreurDepuisReponseHttp,
  normaliserErreurAffichee,
} from "../services/erreurs";

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3000";

interface UseAuthReturn {
  loading: boolean;
  error: string;
  success: string;
  etablissements: Etablissement[];
  login: (payload: LoginPayload) => Promise<boolean>;
  register: (payload: RegisterPayload) => Promise<boolean>;
  setError: (msg: string) => void;
  setSuccess: (msg: string) => void;
}

export function useAuth(onLoginSuccess: (token: string) => void): UseAuthReturn {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [etablissements, setEtablissements] = useState<Etablissement[]>([]);

  useEffect(() => {
    fetchEtablissements();
  }, []);

  const fetchEtablissements = async () => {
    try {
      const res = await fetch(`${API_URL}/etablissement`);
      if (res.ok) {
        const data = await res.json();
        setEtablissements(data || []);
      }
    } catch (err) {
      console.warn("Impossible de contacter l’API pour charger les établissements :", err);
    }
  };

  const login = async ({ email, password, etablissementId }: LoginPayload): Promise<boolean> => {
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      const payload: Record<string, string> = { email, motDePasse: password };
      if (etablissementId) payload.etablissementId = etablissementId;

      const res = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw await erreurDepuisReponseHttp(res, "Échec de la connexion. Vérifiez vos identifiants.");
      const data = await res.json();

      setSuccess("Connexion réussie !");
      localStorage.setItem("token", data.accessToken);
      localStorage.setItem("etablissementId", data.utilisateur.etablissementId);
      onLoginSuccess(data.accessToken);
      return true;
    } catch (err) {
      setError(normaliserErreurAffichee(err, "Serveur injoignable. Veuillez réessayer."));
      return false;
    } finally {
      setLoading(false);
    }
  };

  const register = async (formData: RegisterPayload): Promise<boolean> => {
    setError("");
    setSuccess("");

    setLoading(true);
    try {
      const payload: Record<string, string> = {
        email: formData.email,
        motDePasse: formData.password,
        nom: formData.nom,
        prenom: formData.prenom,
        role: formData.role,
        etablissementId: formData.etablissementId,
      };
      if (formData.telephone) payload.telephone = formData.telephone;

      const res = await fetch(`${API_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw await erreurDepuisReponseHttp(res, "Échec de l’inscription. Vérifiez les informations saisies.");
      await res.json();

      setSuccess("Inscription réussie ! Vous pouvez maintenant vous connecter.");
      return true;
    } catch (err) {
      setError(normaliserErreurAffichee(err, "Serveur injoignable. Veuillez réessayer."));
      return false;
    } finally {
      setLoading(false);
    }
  };

  return { loading, error, success, etablissements, login, register, setError, setSuccess };
}
