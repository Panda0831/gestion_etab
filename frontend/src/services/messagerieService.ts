import { del, get, post, upload } from "./api";
import {
  CreateDiscussionPayload,
  DiscussionDetail,
  DiscussionItem,
  MembreRef,
  MessageItem,
  TypeDiscussion,
} from "../types/messagerie";

export const getDiscussions = (
  type?: TypeDiscussion,
): Promise<DiscussionItem[]> =>
  get<DiscussionItem[]>(`/discussion${type ? `?type=${type}` : ""}`);

export const getDiscussion = (id: string): Promise<DiscussionDetail> =>
  get<DiscussionDetail>(`/discussion/${id}`);

export const createDiscussion = (
  payload: CreateDiscussionPayload,
): Promise<DiscussionDetail> =>
  post<CreateDiscussionPayload, DiscussionDetail>("/discussion", payload);

export const deleteDiscussion = (id: string): Promise<void> =>
  del<void>(`/discussion/${id}`);

export const getMessages = (discussionId: string): Promise<MessageItem[]> =>
  get<MessageItem[]>(`/message/discussion/${discussionId}`);

export const sendMessage = (
  discussionId: string,
  contenu: string,
): Promise<MessageItem> =>
  post<{ discussionId: string; contenu: string }, MessageItem>("/message", {
    discussionId,
    contenu,
  });

export const sendMessageWithFile = (
  discussionId: string,
  contenu: string,
  fichier: File,
): Promise<MessageItem> => {
  const formData = new FormData();
  formData.append("discussionId", discussionId);
  formData.append("contenu", contenu);
  formData.append("fichier", fichier);
  return upload<MessageItem>("/message/avec-fichier", formData);
};

export const getDiscussionMembres = (
  discussionId: string,
): Promise<Array<{ id: string; utilisateurId: string; utilisateur: MembreRef }>> =>
  get(`/discussion-membre/discussion/${discussionId}`);

export const addDiscussionMembre = (
  discussionId: string,
  utilisateurId: string,
): Promise<unknown> =>
  post(
    `/discussion-membre/discussion/${discussionId}`,
    { utilisateurId },
  );

export const removeDiscussionMembre = (
  discussionId: string,
  utilisateurId: string,
): Promise<unknown> =>
  del(`/discussion-membre/discussion/${discussionId}/${utilisateurId}`);
