import { Role } from "./auth";

export type TypeDiscussion = "CLASSE" | "CLUB" | "EVENEMENT" | "GENERAL";

export const TYPE_DISCUSSION_LABELS: Record<TypeDiscussion, string> = {
  GENERAL: "Générale",
  CLASSE: "Classe",
  CLUB: "Club",
  EVENEMENT: "Événement",
};

export interface MembreRef {
  id: string;
  nom: string;
  prenom: string;
  role: Role;
}

export interface MessageItem {
  id: string;
  discussionId: string;
  expediteurId: string;
  contenu: string;
  dateEnvoi: string;
  fichierJoint?: string | null;
  expediteur?: MembreRef | null;
}

export interface DiscussionItem {
  id: string;
  etablissementId: string;
  nom: string;
  type: TypeDiscussion;
  referenceId?: string | null;
  createdAt: string;
  membres?: Array<{ id: string; utilisateurId: string; utilisateur: MembreRef }>;
  messages?: MessageItem[];
  _count?: { messages: number; membres: number };
}

export interface DiscussionDetail extends DiscussionItem {
  messages: MessageItem[];
}

export interface CreateDiscussionPayload {
  nom: string;
  type: TypeDiscussion;
  referenceId?: string;
  membreIds?: string[];
}
