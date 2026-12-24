import { Role } from "./auth";

export type TypeCommunication = "ANNONCE" | "NOTIFICATION";

export type SousTypeCommunication =
  | "ADMISSION_BREVET"
  | "ADMISSION_TEST"
  | "ADMISSION_DOSSIER"
  | "FOURNITURES"
  | "EMPLOI_DU_TEMPS"
  | "TARIFS"
  | "GENERALE"
  | "RESULTAT"
  | "ABSENCE"
  | "PAIEMENT"
  | "NOUVEAU_COURS"
  | "CHANGEMENT_PLANNING";

export const SOUS_TYPES_COMMUNICATION: SousTypeCommunication[] = [
  "GENERALE",
  "ADMISSION_BREVET",
  "ADMISSION_TEST",
  "ADMISSION_DOSSIER",
  "FOURNITURES",
  "EMPLOI_DU_TEMPS",
  "TARIFS",
  "RESULTAT",
  "ABSENCE",
  "PAIEMENT",
  "NOUVEAU_COURS",
  "CHANGEMENT_PLANNING",
];

export const SOUS_TYPE_LABELS: Record<SousTypeCommunication, string> = {
  GENERALE: "Générale",
  ADMISSION_BREVET: "Admission au brevet",
  ADMISSION_TEST: "Admission par test",
  ADMISSION_DOSSIER: "Admission sur dossier",
  FOURNITURES: "Fournitures",
  EMPLOI_DU_TEMPS: "Emploi du temps",
  TARIFS: "Tarifs",
  RESULTAT: "Résultats",
  ABSENCE: "Absence",
  PAIEMENT: "Paiement",
  NOUVEAU_COURS: "Nouveau cours",
  CHANGEMENT_PLANNING: "Changement de planning",
};

export interface CommunicationAuteur {
  id: string;
  nom: string;
  prenom: string;
}

export interface Communication {
  id: string;
  etablissementId: string;
  type: TypeCommunication;
  sousType: SousTypeCommunication;
  titre: string;
  contenu?: string | null;
  datePublication: string;
  publiePar?: string | null;
  visiblePublic: boolean;
  destinataireId?: string | null;
  lu: boolean;
  auteur?: CommunicationAuteur | null;
  destinataire?: CommunicationAuteur | null;
}

export interface Destinataire {
  id: string;
  nom: string;
  prenom: string;
  role: Role;
  email: string;
}

export interface CreateCommunicationPayload {
  type: TypeCommunication;
  sousType?: SousTypeCommunication;
  titre: string;
  contenu?: string;
  visiblePublic?: boolean;
  destinataireId?: string;
}
