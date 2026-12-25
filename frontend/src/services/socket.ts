import { io, Socket } from "socket.io-client";
import { API_URL } from "./api";

export type MessagerieSocket = Socket;

/** Connexion au namespace /messagerie avec le JWT du handshake. */
export function connectMessagerieSocket(): MessagerieSocket {
  const token = localStorage.getItem("token");
  if (!token) {
    throw new Error("Authentification requise pour le temps réel.");
  }

  return io(`${API_URL}/messagerie`, {
    auth: { token },
    transports: ["websocket", "polling"],
    reconnection: true,
  });
}
