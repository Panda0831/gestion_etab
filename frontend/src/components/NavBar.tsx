import { useState, useEffect, useCallback, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence, useMotionValueEvent, useScroll } from "framer-motion";
import { User } from "../types/auth";
import { getCommunications } from "../services/communicationService";
import { useDialogA11y } from "../hooks/useDialogA11y";

interface NavbarProps {
  user: User | null;
  onLogout: () => void;
}

/* SVG Icons */

function HomeIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  );
}

function CalendarNavIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function EvaluationIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <path d="M9 15l2 2 4-4" />
    </svg>
  );
}

function SettingsIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </svg>
  );
}

function CoursIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
      <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function ClubIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="7" r="3.5" />
      <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
      <path d="M16 3.5a3.5 3.5 0 0 1 0 7" />
      <path d="M22 21v-1a6 6 0 0 0-4-5.65" />
    </svg>
  );
}

function ElevesIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 9 12 4 2 9l10 5 10-5z" />
      <path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5" />
      <path d="M22 9v6" />
    </svg>
  );
}

function BellIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function MessageNavIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function PointageIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--primary)" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

interface NavLink {
  to: string;
  label: string;
  icon: (active: boolean) => React.ReactNode;
  roles?: string[];
}

const navLinks: NavLink[] = [
  { to: "/", label: "Accueil", icon: (a) => <HomeIcon active={a} /> },
  { to: "/eleves", label: "Élèves", icon: (a) => <ElevesIcon active={a} />, roles: ["ELEVE", "PROFESSEUR"] },
  { to: "/cours", label: "Cours", icon: (a) => <CoursIcon active={a} />, roles: ["ELEVE"] },
  { to: "/coursProf", label: "Cours", icon: (a) => <CoursIcon active={a} />, roles: ["PROFESSEUR"] },
  { to: "/evaluations", label: "Évaluations", icon: (a) => <EvaluationIcon active={a} />, roles: ["PROFESSEUR"] },
  { to: "/mes-notes", label: "Mes notes", icon: (a) => <EvaluationIcon active={a} />, roles: ["ELEVE", "PARENT"] },
  { to: "/bulletins", label: "Bulletins", icon: (a) => <EvaluationIcon active={a} />, roles: ["ELEVE", "PARENT", "PROFESSEUR"] },
  { to: "/emploi-du-temps", label: "Emploi du temps", icon: (a) => <CalendarNavIcon active={a} /> },
  { to: "/club", label: "Clubs", icon: (a) => <ClubIcon active={a} /> },
  { to: "/annonces", label: "Annonces", icon: (a) => <BellIcon active={a} /> },
  { to: "/messagerie", label: "Messagerie", icon: (a) => <MessageNavIcon active={a} /> },
  { to: "/pointage", label: "Pointage", icon: (a) => <PointageIcon active={a} />, roles: ["PROFESSEUR", "SECRETAIRE", "DIRECTEUR"] },
  { to: "/parametres", label: "Paramètres", icon: (a) => <SettingsIcon active={a} />, roles: ["DIRECTEUR"] },
];


function Navbar({ user, onLogout }: NavbarProps) {
  const location = useLocation();
  const { scrollY } = useScroll();

  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuRef = useDialogA11y({ open: mobileOpen, onClose: () => setMobileOpen(false) });
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      getCommunications({ unreadOnly: true })
        .then((list) => !cancelled && setUnreadCount(list.length))
        .catch(() => !cancelled && setUnreadCount(0));
    };
    refresh();
    window.addEventListener("communication-updated", refresh);
    return () => {
      cancelled = true;
      window.removeEventListener("communication-updated", refresh);
    };
  }, [user, location.pathname]);

  // Track scroll direction
  const handleScroll = useCallback(
    (_latest: number, prev: number) => {
      const direction = _latest > prev ? "down" : "up";
      if (_latest < 60) {
        setHidden(false);
      } else {
        setHidden(direction === "down");
      }
      setScrolled(_latest > 10);
    },
    [],
  );

  useMotionValueEvent(scrollY, "change", handleScroll);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    return location.pathname.startsWith(path);
  };

  const visibleLinks = useMemo(
  () => navLinks.filter((link) => !link.roles || (user && link.roles.includes(user.role))),
  [user],
);

  return (
    <>
      <motion.nav
        className={`scroll-navbar ${scrolled ? "scrolled" : ""}`}
        variants={{
          visible: { y: 0 },
          hidden: { y: -100 },
        }}
        animate={hidden ? "hidden" : "visible"}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="scroll-navbar-inner">
          {/* ── Brand ── */}
          <Link to="/" className="scroll-nav-brand">
            <motion.div
              className="scroll-nav-logo"
              whileHover={{ rotate: [0, -8, 8, -4, 0], scale: 1.05 }}
              transition={{ duration: 0.4 }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
                <path d="M6 6h10" />
                <path d="M6 10h10" />
              </svg>
            </motion.div>
            <motion.span
              className="scroll-nav-brand-text"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 }}
            >
              EduGest
            </motion.span>
          </Link>

          {/* ── Desktop Links ── */}
          {user && (
            <div className="scroll-nav-links">
              {visibleLinks.map((link) => {
                const active = isActive(link.to);
                return (
                  <Link key={link.to} to={link.to} className={`scroll-nav-link ${active ? "active" : ""}`}>
                    {link.icon(active)}
                    <span>{link.label}</span>
                    {link.to === "/annonces" && unreadCount > 0 && (
                      <span className="scroll-nav-badge">{unreadCount}</span>
                    )}
                    {active && (
                      <motion.div
                        className="scroll-nav-indicator"
                        layoutId="nav-indicator"
                        transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      />
                    )}
                  </Link>
                );
              })}
            </div>
          )}

          {/* ── Right side ── */}
          <div className="scroll-nav-right">
            {user ? (
              <>
                {/* User pill (lien vers Mon profil) */}
                <Link
                  to="/mon-profil"
                  className={`scroll-nav-user ${isActive("/mon-profil") ? "active" : ""}`}
                  title="Mon profil"
                  aria-label="Mon profil"
                >
                  <div className="scroll-nav-avatar">
                    {user.prenom?.[0]}{user.nom?.[0]}
                  </div>
                  <div className="scroll-nav-user-info">
                    <span className="scroll-nav-user-name">{user.prenom} {user.nom}</span>
                    <span className="scroll-nav-user-role">{user.role}</span>
                  </div>
                </Link>

                {/* Logout */}
                <motion.button
                  className="scroll-nav-logout"
                  onClick={onLogout}
                  aria-label="Se déconnecter"
                  title="Se déconnecter"
                  whileHover={{ scale: 1.04, backgroundColor: "#fef2f2", color: "#ef4444" }}
                  whileTap={{ scale: 0.96 }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                </motion.button>
              </>
            ) : (
              <Link to="/inscription" className="scroll-nav-cta">
                Inscription
              </Link>
            )}

            {/* ── Mobile hamburger ── */}
            {user && (
              <button
                className={`scroll-nav-hamburger ${mobileOpen ? "open" : ""}`}
                onClick={() => setMobileOpen(!mobileOpen)}
                aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
                aria-expanded={mobileOpen}
                aria-controls="menu-mobile-principal"
              >
                <span />
                <span />
                <span />
              </button>
            )}
          </div>
        </div>
      </motion.nav>

      {/* ── Mobile menu overlay ── */}
      <AnimatePresence>
        {mobileOpen && user && (
          <motion.div
            className="scroll-nav-mobile-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setMobileOpen(false)}
          >
            <motion.div
              ref={mobileMenuRef}
              id="menu-mobile-principal"
              role="dialog"
              aria-modal="true"
              aria-label="Menu de navigation"
              className="scroll-nav-mobile-menu"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="scroll-nav-mobile-user">
                <div className="scroll-nav-avatar large">
                  {user.prenom?.[0]}{user.nom?.[0]}
                </div>
                <span className="scroll-nav-user-name">{user.prenom} {user.nom}</span>
                <span className="scroll-nav-user-role">{user.role}</span>
              </div>

              <div className="scroll-nav-mobile-links">
                {visibleLinks.map((link, i) => {
                  const active = isActive(link.to);
                  return (
                    <motion.div
                      key={link.to}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.1 + i * 0.05 }}
                    >
                      <Link
                        to={link.to}
                        onClick={() => setMobileOpen(false)}
                        className={`scroll-nav-mobile-link ${active ? "active" : ""}`}
                        aria-current={active ? "page" : undefined}
                      >
                        {link.icon(active)}
                        <span>{link.label}</span>
                        {link.to === "/annonces" && unreadCount > 0 && (
                          <span className="scroll-nav-badge">{unreadCount}</span>
                        )}
                      </Link>
                    </motion.div>
                  );
                })}
              </div>

              <Link
                to="/mon-profil"
                onClick={() => setMobileOpen(false)}
                className={`scroll-nav-mobile-link ${isActive("/mon-profil") ? "active" : ""}`}
                aria-current={isActive("/mon-profil") ? "page" : undefined}
              >
                <SettingsIcon active={isActive("/mon-profil")} />
                <span>Mon profil</span>
              </Link>

              <motion.button
                className="scroll-nav-mobile-logout"
                onClick={onLogout}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.35 }}
                whileTap={{ scale: 0.96 }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Se déconnecter
              </motion.button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export default Navbar;
