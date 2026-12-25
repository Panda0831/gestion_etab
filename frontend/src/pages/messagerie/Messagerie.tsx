import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { User } from "../../types/auth";
import { Destinataire } from "../../types/communication";
import { Classe } from "../../types/structure";
import {
  CreateDiscussionPayload,
  DiscussionDetail,
  DiscussionItem,
  MessageItem,
  TYPE_DISCUSSION_LABELS,
  TypeDiscussion,
} from "../../types/messagerie";
import {
  addDiscussionMembre,
  createDiscussion,
  deleteDiscussion,
  getDiscussion,
  getDiscussionMembres,
  getDiscussions,
  getMessages,
  removeDiscussionMembre,
  sendMessage,
  sendMessageWithFile,
} from "../../services/messagerieService";
import { get } from "../../services/api";
import { connectMessagerieSocket } from "../../services/socket";
import "./Messagerie.css";

type Filtre = "TOUTES" | TypeDiscussion;

const FILTRES: Filtre[] = ["TOUTES", "GENERAL", "CLASSE", "CLUB", "EVENEMENT"];
const TYPES: TypeDiscussion[] = ["GENERAL", "CLASSE", "CLUB", "EVENEMENT"];

interface ClubRef {
  id: string;
  nom: string;
  type: "CLUB" | "EVENEMENT";
}

const formInitial = {
  nom: "",
  type: "GENERAL" as TypeDiscussion,
  referenceId: "",
  membreIds: [] as string[],
};

const formatHeure = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const membreLabel = (m?: { prenom: string; nom: string } | null) =>
  m ? `${m.prenom} ${m.nom}`.trim() : "Utilisateur";

const nomPieceJointe = (url: string) =>
  decodeURIComponent(url.split("?")[0].split("/").pop() ?? "Pièce jointe").replace(
    /^[0-9a-f-]{36}-/i,
    "",
  );

const estImage = (url: string) =>
  /\.(png|jpe?g|gif|webp|bmp)$/i.test(url.split("?")[0]);

const mergeMessage = (prev: MessageItem[], incoming: MessageItem) => {
  const without = prev.filter((m) => m.id !== incoming.id);
  return [...without, incoming].sort(
    (a, b) =>
      new Date(a.dateEnvoi).getTime() - new Date(b.dateEnvoi).getTime(),
  );
};

export default function Messagerie({ user }: { user: User }) {
  const peutCreer =
    user.role === "DIRECTEUR" ||
    user.role === "SECRETAIRE" ||
    user.role === "PROFESSEUR";
  const peutSupprimer =
    user.role === "DIRECTEUR" || user.role === "SECRETAIRE";

  const [filtre, setFiltre] = useState<Filtre>("TOUTES");
  const [discussions, setDiscussions] = useState<DiscussionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<DiscussionDetail | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contenu, setContenu] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(formInitial);
  const [classes, setClasses] = useState<Classe[]>([]);
  const [clubs, setClubs] = useState<ClubRef[]>([]);
  const [destinataires, setDestinataires] = useState<Destinataire[]>([]);
  const [creating, setCreating] = useState(false);
  const [formMsg, setFormMsg] = useState<{ ok: boolean; texte: string } | null>(
    null,
  );

  const [showMembres, setShowMembres] = useState(false);
  const [membres, setMembres] = useState<
    Array<{ id: string; utilisateurId: string; utilisateur: any }>
  >([]);
  const [addMembreId, setAddMembreId] = useState("");
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const loadDiscussions = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const list = await getDiscussions();
      setDiscussions(list);
      setSelectedId((prev) =>
        prev && list.some((d) => d.id === prev) ? prev : list[0]?.id ?? "",
      );
    } catch (err) {
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : "Impossible de charger les discussions.",
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiscussions();
  }, [loadDiscussions]);

  useEffect(() => {
    if (!peutCreer) return;
    Promise.all([
      get<Classe[]>("/classe"),
      get<ClubRef[]>("/club-evenement"),
      get<Destinataire[]>("/communication/destinataires"),
    ])
      .then(([c, cl, d]) => {
        setClasses(c);
        setClubs(cl);
        setDestinataires(d);
      })
      .catch(() => {});
  }, [peutCreer]);

  const loadThread = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null);
      setMessages([]);
      return;
    }
    try {
      const [disc, msgs] = await Promise.all([getDiscussion(id), getMessages(id)]);
      setDetail(disc);
      setMessages(msgs);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible d'ouvrir la discussion.",
      );
    }
  }, []);

  useEffect(() => {
    loadThread(selectedId);
  }, [selectedId, loadThread]);

  const showMembresRef = useRef(showMembres);
  showMembresRef.current = showMembres;

  // Temps réel : abonnement aux événements du namespace /messagerie
  useEffect(() => {
    let socket: Socket;
    try {
      socket = connectMessagerieSocket();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Temps réel indisponible.");
      return;
    }
    socketRef.current = socket;

    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));

    socket.on("message:created", (message: MessageItem) => {
      if (message.discussionId === selectedIdRef.current) {
        setMessages((prev) => mergeMessage(prev, message));
      }
      loadDiscussions(true);
    });

    socket.on("message:updated", (message: MessageItem) => {
      if (message.discussionId === selectedIdRef.current) {
        setMessages((prev) => mergeMessage(prev, message));
      }
      loadDiscussions(true);
    });

    socket.on(
      "message:deleted",
      (payload: { id: string; discussionId: string }) => {
        if (payload.discussionId === selectedIdRef.current) {
          setMessages((prev) => prev.filter((m) => m.id !== payload.id));
        }
        loadDiscussions(true);
      },
    );

    socket.on("discussion:created", (payload: { id: string }) => {
      socket.emit("join-discussion", payload.id);
      loadDiscussions(true);
    });

    socket.on("discussion:updated", (payload: { id: string }) => {
      if (payload.id === selectedIdRef.current) {
        loadThread(payload.id);
        if (showMembresRef.current) {
          getDiscussionMembres(payload.id)
            .then(setMembres)
            .catch(() => {});
        }
      }
      loadDiscussions(true);
    });

    socket.on("discussion:deleted", (payload: { id: string }) => {
      if (payload.id === selectedIdRef.current) {
        setSelectedId("");
      }
      loadDiscussions(true);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [loadDiscussions, loadThread]);

  useEffect(() => {
    if (connected && selectedId) {
      socketRef.current?.emit("join-discussion", selectedId);
    }
  }, [connected, selectedId]);

  useEffect(() => {
    if (!showMembres || !selectedId) return;
    getDiscussionMembres(selectedId)
      .then(setMembres)
      .catch(() => setMembres([]));
  }, [showMembres, selectedId]);

  const filtered = useMemo(
    () =>
      filtre === "TOUTES"
        ? discussions
        : discussions.filter((d) => d.type === filtre),
    [discussions, filtre],
  );

  const grouped = useMemo(() => {
    return TYPES.map((type) => ({
      type,
      items: filtered.filter((d) => d.type === type),
    })).filter((group) => group.items.length > 0);
  }, [filtered]);

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || (!contenu.trim() && !fichier)) return;
    setSending(true);
    try {
      const created = fichier
        ? await sendMessageWithFile(selectedId, contenu.trim(), fichier)
        : await sendMessage(selectedId, contenu.trim());
      setMessages((prev) => mergeMessage(prev, created));
      setContenu("");
      setFichier(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      loadDiscussions(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible d'envoyer le message.",
      );
    } finally {
      setSending(false);
    }
  };

  const soumettreCreation = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    if (form.type !== "GENERAL" && !form.referenceId) {
      setFormMsg({
        ok: false,
        texte: "Sélectionnez une classe ou un club/événement.",
      });
      return;
    }
    setCreating(true);
    try {
      const payload: CreateDiscussionPayload = {
        nom: form.nom.trim(),
        type: form.type,
        ...(form.type !== "GENERAL" ? { referenceId: form.referenceId } : {}),
        ...(form.membreIds.length ? { membreIds: form.membreIds } : {}),
      };
      const created = await createDiscussion(payload);
      setForm(formInitial);
      setShowCreate(false);
      await loadDiscussions();
      setSelectedId(created.id);
      setFormMsg({ ok: true, texte: "Discussion créée." });
    } catch (err) {
      setFormMsg({
        ok: false,
        texte: err instanceof Error ? err.message : "Impossible de créer la discussion.",
      });
    } finally {
      setCreating(false);
    }
  };

  const supprimer = async () => {
    if (!selectedId || !window.confirm("Supprimer cette discussion ?")) return;
    try {
      await deleteDiscussion(selectedId);
      setSelectedId("");
      await loadDiscussions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de supprimer la discussion.",
      );
    }
  };

  const ajouterMembre = async () => {
    if (!selectedId || !addMembreId) return;
    try {
      await addDiscussionMembre(selectedId, addMembreId);
      setAddMembreId("");
      const list = await getDiscussionMembres(selectedId);
      setMembres(list);
      loadDiscussions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible d'ajouter le membre.",
      );
    }
  };

  const retirerMembre = async (utilisateurId: string) => {
    if (!selectedId) return;
    try {
      await removeDiscussionMembre(selectedId, utilisateurId);
      setMembres((prev) => prev.filter((m) => m.utilisateurId !== utilisateurId));
      loadDiscussions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de retirer le membre.",
      );
    }
  };

  const references = useMemo(() => {
    if (form.type === "CLASSE")
      return classes.map((c) => ({
        id: c.id,
        label: `${c.niveau ? `${c.niveau.nom} - ` : ""}${c.nom}`,
      }));
    if (form.type === "CLUB" || form.type === "EVENEMENT")
      return clubs
        .filter((c) => c.type === form.type)
        .map((c) => ({ id: c.id, label: c.nom }));
    return [];
  }, [form.type, classes, clubs]);

  return (
    <div className="msg-page">
      <header className="msg-header">
        <div>
          <p className="msg-eyebrow">Communication</p>
          <h1 className="msg-title">Messagerie</h1>
          <p className="msg-subtitle">
            Discussions groupées par classe, club, événement ou périmètre général.
          </p>
        </div>
        <div className="msg-header-actions">
          <span
            className={`msg-live ${connected ? "msg-live--on" : "msg-live--off"}`}
            title={
              connected
                ? "Connecté au serveur temps réel"
                : "Connexion temps réel indisponible"
            }
          >
            <i className="msg-live-dot" />
            {connected ? "En direct" : "Hors ligne"}
          </span>
          {peutCreer && (
            <button
              type="button"
              className="msg-btn msg-btn--primary"
              onClick={() => setShowCreate((v) => !v)}
            >
              {showCreate ? "Fermer" : "+ Nouvelle discussion"}
            </button>
          )}
        </div>
      </header>

      {showCreate && peutCreer && (
        <section className="msg-create">
          <h2>Créer une discussion</h2>
          <form onSubmit={soumettreCreation} className="msg-create-form">
            <div className="msg-create-row">
              <label className="msg-field">
                <span>Nom</span>
                <input
                  required
                  maxLength={255}
                  placeholder="Ex. Classe Terminale A"
                  value={form.nom}
                  onChange={(e) => setForm({ ...form, nom: e.target.value })}
                />
              </label>
              <label className="msg-field">
                <span>Type</span>
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      type: e.target.value as TypeDiscussion,
                      referenceId: "",
                    })
                  }
                >
                  {TYPES.map((t) => (
                    <option key={t} value={t}>
                      {TYPE_DISCUSSION_LABELS[t]}
                    </option>
                  ))}
                </select>
              </label>
              {form.type !== "GENERAL" && (
                <label className="msg-field">
                  <span>
                    {form.type === "CLASSE" ? "Classe" : "Club / Événement"}
                  </span>
                  <select
                    required
                    value={form.referenceId}
                    onChange={(e) =>
                      setForm({ ...form, referenceId: e.target.value })
                    }
                  >
                    <option value="">Choisir…</option>
                    {references.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="msg-field">
              <span>Membres supplémentaires (optionnel)</span>
              <select
                multiple
                size={4}
                value={form.membreIds}
                onChange={(e) =>
                  setForm({
                    ...form,
                    membreIds: Array.from(e.target.selectedOptions, (o) => o.value),
                  })
                }
              >
                {destinataires.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.prenom} {d.nom} · {d.role}
                  </option>
                ))}
              </select>
            </label>

            <div className="msg-create-footer">
              <button
                type="submit"
                className="msg-btn msg-btn--primary"
                disabled={creating}
              >
                {creating ? "Création…" : "Créer"}
              </button>
              {formMsg && (
                <span
                  className={`msg-form-msg ${formMsg.ok ? "msg-form-msg--ok" : "msg-form-msg--error"}`}
                >
                  {formMsg.texte}
                </span>
              )}
            </div>
          </form>
        </section>
      )}

      {error && <div className="msg-alert msg-alert--error">{error}</div>}

      <div className="msg-layout">
        <aside className="msg-sidebar">
          <div className="msg-filters">
            {FILTRES.map((f) => (
              <button
                key={f}
                type="button"
                className={`msg-filter ${filtre === f ? "active" : ""}`}
                onClick={() => setFiltre(f)}
              >
                {f === "TOUTES" ? "Toutes" : TYPE_DISCUSSION_LABELS[f]}
              </button>
            ))}
          </div>

          <div className="msg-list">
            {loading ? (
              <p className="msg-empty-inline">Chargement…</p>
            ) : grouped.length === 0 ? (
              <p className="msg-empty-inline">Aucune discussion.</p>
            ) : (
              grouped.map((group) => (
                <div key={group.type} className="msg-group">
                  <h3 className="msg-group-title">
                    {TYPE_DISCUSSION_LABELS[group.type]} ({group.items.length})
                  </h3>
                  {group.items.map((d) => {
                    const last = d.messages?.[0];
                    return (
                      <button
                        key={d.id}
                        type="button"
                        className={`msg-discussion ${selectedId === d.id ? "active" : ""}`}
                        onClick={() => {
                          setSelectedId(d.id);
                          setShowMembres(false);
                        }}
                      >
                        <strong>{d.nom}</strong>
                        <span className="msg-discussion-meta">
                          {last
                            ? `${membreLabel(last.expediteur)} : ${last.contenu || `📎 ${nomPieceJointe(last.fichierJoint ?? "")}`}`
                            : "Aucun message"}
                        </span>
                        <span className="msg-discussion-count">
                          {d._count?.messages ?? 0} message(s) ·{" "}
                          {d._count?.membres ?? 0} membre(s)
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </aside>

        <section className="msg-thread">
          {!selectedId || !detail ? (
            <div className="msg-empty">Sélectionnez une discussion.</div>
          ) : (
            <>
              <div className="msg-thread-header">
                <div>
                  <span className="msg-thread-badge">
                    {TYPE_DISCUSSION_LABELS[detail.type]}
                  </span>
                  <h2>{detail.nom}</h2>
                </div>
                <div className="msg-thread-actions">
                  <button
                    type="button"
                    className="msg-btn msg-btn--ghost"
                    onClick={() => setShowMembres((v) => !v)}
                  >
                    Membres ({detail.membres?.length ?? 0})
                  </button>
                  {peutSupprimer && (
                    <button
                      type="button"
                      className="msg-btn msg-btn--danger"
                      onClick={supprimer}
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              </div>

              {showMembres && (
                <div className="msg-members">
                  <h3>Participants</h3>
                  <div className="msg-members-list">
                    {membres.map((m) => (
                      <span key={m.id} className="msg-member-chip">
                        {membreLabel(m.utilisateur)}
                        {(peutCreer || m.utilisateurId === user.id) && (
                          <button
                            type="button"
                            aria-label="Retirer"
                            onClick={() => retirerMembre(m.utilisateurId)}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {peutCreer && (
                    <div className="msg-member-add">
                      <select
                        value={addMembreId}
                        onChange={(e) => setAddMembreId(e.target.value)}
                      >
                        <option value="">Ajouter un membre…</option>
                        {destinataires
                          .filter(
                            (d) =>
                              !membres.some((m) => m.utilisateurId === d.id),
                          )
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.prenom} {d.nom} · {d.role}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="msg-btn msg-btn--ghost"
                        disabled={!addMembreId}
                        onClick={ajouterMembre}
                      >
                        Ajouter
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="msg-messages">
                {messages.length === 0 ? (
                  <p className="msg-empty-inline">
                    Soyez le premier à écrire dans cette discussion.
                  </p>
                ) : (
                  messages.map((m) => {
                    const own = m.expediteurId === user.id;
                    return (
                      <div
                        key={m.id}
                        className={`msg-bubble ${own ? "msg-bubble--own" : ""}`}
                      >
                        <div className="msg-bubble-head">
                          <strong>{membreLabel(m.expediteur)}</strong>
                          <time>{formatHeure(m.dateEnvoi)}</time>
                        </div>
                        {m.contenu && <p>{m.contenu}</p>}
                        {m.fichierJoint && (
                          <a
                            className="msg-bubble-file"
                            href={m.fichierJoint}
                            target="_blank"
                            rel="noopener noreferrer"
                            download
                          >
                            {estImage(m.fichierJoint) && (
                              <img
                                className="msg-bubble-thumb"
                                src={m.fichierJoint}
                                alt={nomPieceJointe(m.fichierJoint)}
                              />
                            )}
                            <span>📎 {nomPieceJointe(m.fichierJoint)}</span>
                          </a>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <form className="msg-composer" onSubmit={envoyer}>
                <input
                  ref={fileInputRef}
                  type="file"
                  hidden
                  onChange={(e) => {
                    const selected = e.target.files?.[0] ?? null;
                    if (selected && selected.size > 10 * 1024 * 1024) {
                      setError("Le fichier dépasse la limite de 10 Mo.");
                      e.target.value = "";
                      return;
                    }
                    setError(null);
                    setFichier(selected);
                  }}
                />
                <div className="msg-composer-main">
                  {fichier && (
                    <div className="msg-composer-file">
                      <span>📎 {fichier.name}</span>
                      <button
                        type="button"
                        aria-label="Retirer la pièce jointe"
                        onClick={() => {
                          setFichier(null);
                          if (fileInputRef.current)
                            fileInputRef.current.value = "";
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )}
                  <div className="msg-composer-row">
                    <button
                      type="button"
                      className="msg-btn msg-btn--ghost"
                      onClick={() => fileInputRef.current?.click()}
                      title="Joindre un fichier (10 Mo max)"
                    >
                      📎 Joindre
                    </button>
                    <input
                      className="msg-composer-input"
                      maxLength={5000}
                      placeholder="Écrire un message…"
                      value={contenu}
                      onChange={(e) => setContenu(e.target.value)}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="msg-btn msg-btn--primary"
                  disabled={sending || (!contenu.trim() && !fichier)}
                >
                  {sending ? "Envoi…" : "Envoyer"}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
