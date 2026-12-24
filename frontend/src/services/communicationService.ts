import { del, get, patch, post } from "./api";
import {
  Communication,
  CreateCommunicationPayload,
  Destinataire,
  TypeCommunication,
} from "../types/communication";

export const getCommunications = (
  options: { type?: TypeCommunication; unreadOnly?: boolean } = {},
): Promise<Communication[]> => {
  const params = new URLSearchParams();
  if (options.type) params.set("type", options.type);
  if (options.unreadOnly) params.set("unreadOnly", "true");
  const query = params.toString();
  return get<Communication[]>(`/communication${query ? `?${query}` : ""}`);
};

export const getNotifications = (): Promise<Communication[]> =>
  get<Communication[]>("/communication/notifications");

export const getDestinataires = (): Promise<Destinataire[]> =>
  get<Destinataire[]>("/communication/destinataires");

export const createCommunication = (
  payload: CreateCommunicationPayload,
): Promise<Communication> => post<CreateCommunicationPayload, Communication>("/communication", payload);

export const markNotificationRead = (id: string): Promise<Communication> =>
  patch<Record<string, never>, Communication>(`/communication/${id}/lu`, {});

export const deleteCommunication = (id: string): Promise<void> =>
  del<void>(`/communication/${id}`);
