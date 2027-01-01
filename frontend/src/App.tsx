import { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation, Navigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import Navbar from "./components/NavBar";
import RealtimeNotifications from "./components/RealtimeNotifications";
import Login from "./components/Login";
import Home from "./pages/Home";
import Inscription from "./pages/Inscription";
import Configuration from "./pages/Configuration";
import DirectorDashboard from "./pages/director/DirectorDashboard";
import CoursEleve from "./pages/cours/CoursEleve";  
import CoursProfesseur from "./pages/cours/CoursProfesseur";
import NouveauCours from "./pages/cours/NouveauCours";  
import Clubs from "./pages/clubs/Clubs";
import { User } from "./types/auth";
import "./App.css";
import ListeEleves from "./pages/ListEleve";
import EspaceBureau from "./pages/clubs/EspaceBureau";
import DemandesActivites from "./pages/clubs/DemandesActivites";
import EmploiDuTemps from "./pages/emploiDuTemps/EmploiDuTemps";
import Evaluations from "./pages/evaluations/Evaluations";
import Bulletins from "./pages/bulletins/Bulletins";
import MesNotes from "./pages/notes/MesNotes";
import Annonces from "./pages/communication/Annonces";
import Messagerie from "./pages/messagerie/Messagerie";
import MonProfil from "./pages/profil/MonProfil";
import MotDePasseOublie from "./pages/auth/MotDePasseOublie";
import ReinitialiserMotDePasse from "./pages/auth/ReinitialiserMotDePasse";
import Pointage from "./pages/pointage/Pointage";


const API_URL = "http://localhost:3000";

interface AnimatedRoutesProps {
  user: User | null;
  onLoginSuccess: (token: string, mockUser?: User | null) => Promise<void>;
  onLogout: () => void;
  onProfileUpdated: (user: User) => void;
}

// Composant interne pour pouvoir utiliser useLocation
// (obligatoire d'être A L'INTERIEUR du BrowserRouter)
export function AnimatedRoutes({
  user,
  onLoginSuccess,
  onLogout,
  onProfileUpdated,
}: AnimatedRoutesProps) {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route
          path="/"
          element={
            user ? (
              user.role === "DIRECTEUR" ? (
                <DirectorDashboard user={user} onLogout={onLogout} />
              ) : (
                <Home user={user} />
              )
            ) : (
              <Login
                onLoginSuccess={onLoginSuccess}
                onLogout={onLogout}
                currentUser={user}
              />
            )
          }
        />
        <Route
          path="/inscription"
          element={<Inscription onLoginSuccess={onLoginSuccess} />}
        />
        <Route path="/mot-de-passe-oublie" element={<MotDePasseOublie />} />
        <Route
          path="/reinitialisation-mot-de-passe"
          element={<ReinitialiserMotDePasse />}
        />
        <Route path="/eleves" element={<ListeEleves />} />
        <Route
          path="/configuration"
          element={
            user?.role === "DIRECTEUR" ? (
              <Configuration user={user} />
            ) : (
              <Home user={user} />
            )
          }
        />
        <Route
          path="/parametres"
          element={
            user?.role === "DIRECTEUR" ? (
              <Configuration user={user} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/cours"
          element={
            user?.role === "ELEVE" ? (
              <CoursEleve user={user} />
            ) : (
              <Home user={user} />
            )
          }
        />
        <Route
          path="/coursProf"
          element={
            user?.role === "PROFESSEUR" ? (
              <CoursProfesseur user={user} />
            ) : (
              <Home user={user} />
            )
          }
        />
        <Route
          path="/coursProf/Nouveau"
          element={
            user?.role === "PROFESSEUR" ? (
              <NouveauCours user={user} />
            ) : (
              <Home user={user} />
            )
          }
        />
        <Route
          path="/coursProf/:id/modifier"
          element={
            user?.role === "PROFESSEUR" ? (
              <NouveauCours user={user} />
            ) : (
              <Home user={user} />
            )
          }
        />
        <Route
          path="/club"
          element={
            user ? <Clubs user={user} /> : <Navigate to="/" replace />
          }
        />

        <Route path="/club/bureau/:id" element={<EspaceBureau />} />
        <Route path="/club/:id/activites" element={<DemandesActivites />} />
        <Route
          path="/emploi-du-temps"
          element={user ? <EmploiDuTemps user={user} /> : <Navigate to="/" replace />}
        />
        <Route
          path="/evaluations"
          element={
            user && (user.role === "PROFESSEUR" || user.role === "DIRECTEUR") ? (
              <Evaluations user={user} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/bulletins"
          element={user ? <Bulletins user={user} /> : <Navigate to="/" replace />}
        />
        <Route
          path="/mes-notes"
          element={
            user && (user.role === "ELEVE" || user.role === "PARENT") ? (
              <MesNotes user={user} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/annonces"
          element={
            user ? <Annonces user={user} /> : <Navigate to="/" replace />
          }
        />
        <Route
          path="/messagerie"
          element={
            user ? <Messagerie user={user} /> : <Navigate to="/" replace />
          }
        />
        <Route
          path="/mon-profil"
          element={
            user ? (
              <MonProfil user={user} onProfileUpdated={onProfileUpdated} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/pointage"
          element={
            user &&
            (user.role === "PROFESSEUR" ||
              user.role === "SECRETAIRE" ||
              user.role === "DIRECTEUR") ? (
              <Pointage user={user} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
      </Routes>
    </AnimatePresence>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const storedToken = localStorage.getItem("token");
    if (storedToken) {
      fetchUserProfile(storedToken);
    }
  }, []);

  const fetchUserProfile = async (token: string): Promise<void> => {
    try {
      const res = await fetch(`${API_URL}/auth/profile`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const profile: User = await res.json();
        setUser(profile);
      } else {
        localStorage.removeItem("token");
      }
    } catch (err) {
      console.error("Erreur lors de la récupération du profil utilisateur :", err);
    }
  };

  const handleLoginSuccess = async (
    token: string,
    mockUser: User | null = null,
  ): Promise<void> => {
    if (token) {
      await fetchUserProfile(token);
    } else if (mockUser) {
      setUser(mockUser);
    }
  };

  const handleLogout = (): void => {
    localStorage.removeItem("token");
    setUser(null);
  };

  const handleProfileUpdated = (updatedUser: User): void => {
    setUser((prev) => (prev ? { ...prev, ...updatedUser } : prev));
  };

  const isDirector = user?.role === "DIRECTEUR";

  return (
    <BrowserRouter>
      <div className={`app-container ${user ? "app-logged-in" : "app-guest"} ${isDirector ? "app-director-mode" : ""}`}>
        <a href="#contenu-principal" className="skip-link">Aller au contenu principal</a>
        {!isDirector && <Navbar user={user} onLogout={handleLogout} />}
        <RealtimeNotifications user={user} />
        {isDirector ? (
          <div id="contenu-principal" tabIndex={-1}>
            <AnimatedRoutes
              user={user}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              onProfileUpdated={handleProfileUpdated}
            />
          </div>
        ) : (
          <main id="contenu-principal" tabIndex={-1}>
            <AnimatedRoutes
              user={user}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              onProfileUpdated={handleProfileUpdated}
            />
          </main>
        )}
      </div>
    </BrowserRouter>
  );
}

export default App;
