export const MESSAGE_RESEAU_FR =
  "Impossible de contacter le serveur. Vérifiez votre connexion ou réessayez dans un instant.";

/** Libellés de repli en français par code HTTP lorsque l'API ne fournit pas de message. */
export const LIBELLES_HTTP_FR: Record<number, string> = {
  400: "La requête contient des données invalides.",
  401: "Votre session a expiré ou votre jeton est invalide. Veuillez vous reconnecter.",
  403: "Vous n’avez pas les droits nécessaires pour effectuer cette action.",
  404: "La ressource demandée est introuvable.",
  405: "Cette méthode n’est pas autorisée sur cette ressource.",
  409: "Cette action entre en conflit avec une donnée déjà existante.",
  413: "Le fichier ou les données envoyées dépassent la taille maximale autorisée.",
  415: "Le format du fichier envoyé n’est pas pris en charge.",
  422: "Certaines informations fournies ne sont pas valides.",
  429: "Trop de requêtes envoyées. Veuillez patienter quelques instants.",
  500: "Le serveur a rencontré une erreur interne. Veuillez réessayer plus tard.",
  501: "Cette fonctionnalité n’est pas encore disponible.",
  502: "Le serveur est temporairement injoignable (erreur de passerelle).",
  503: "Le service est temporairement indisponible. Veuillez réessayer plus tard.",
  504: "Le serveur a mis trop de temps à répondre. Veuillez réessayer.",
};

/** Messages techniques anglais pouvant provenir de NestJS, Multer ou body-parser. */
const MESSAGES_TECHNIQUES_FR: Record<string, string> = {
  "Bad Request": LIBELLES_HTTP_FR[400],
  Unauthorized: "Vous devez être connecté pour accéder à cette ressource.",
  Forbidden: LIBELLES_HTTP_FR[403],
  "Not Found": LIBELLES_HTTP_FR[404],
  "Internal Server Error": LIBELLES_HTTP_FR[500],
  "Payload Too Large": LIBELLES_HTTP_FR[413],
  "PayloadTooLargeError: request entity too large": LIBELLES_HTTP_FR[413],
  "request entity too large": LIBELLES_HTTP_FR[413],
  "Too Many Requests": LIBELLES_HTTP_FR[429],
  "File too large": "Le fichier dépasse la taille maximale autorisée.",
  "Too many files": "Trop de fichiers ont été envoyés dans cette requête.",
  "Too few files": "Le nombre de fichiers envoyés est insuffisant.",
  "Unexpected field": "Un champ de fichier inattendu a été envoyé.",
  "Unexpected end of JSON input": "Le corps JSON envoyé est incomplet ou invalide.",
  "jwt malformed": "Votre jeton de session est invalide. Veuillez vous reconnecter.",
  "jwt expired": "Votre session a expiré. Veuillez vous reconnecter.",
  "jwt not active": "Votre jeton de session n’est pas encore actif.",
  "Failed to fetch": MESSAGE_RESEAU_FR,
  "Network Error": MESSAGE_RESEAU_FR,
  NetworkError: MESSAGE_RESEAU_FR,
};

/** Détecte une erreur réseau du navigateur (fetch rejeté). */
export function estErreurReseau(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === "TypeError" ||
    /failed to fetch|networkerror|network error|load failed|fetch failed/i.test(
      err.message,
    )
  );
}

/** Traduit un message technique anglais connu s'il n'est pas déjà localisé. */
export function traduireMessageTechnique(message: string): string {
  const direct = MESSAGES_TECHNIQUES_FR[message.trim()];
  if (direct) return direct;
  if (/^Unexpected token/i.test(message) || /in JSON at position/i.test(message)) {
    return "La réponse ou les données JSON sont mal formées.";
  }
  if (/^Cannot (GET|POST|PUT|PATCH|DELETE) /i.test(message)) {
    return "L’adresse demandée n’existe pas sur le serveur.";
  }
  return message;
}

/** Extrait un message d'erreur lisible en français depuis le corps JSON d'une réponse HTTP. */
export function extraireMessageDepuisReponse(
  data: unknown,
  status: number,
  messageParDefaut?: string,
): string {
  const repli =
    messageParDefaut ??
    LIBELLES_HTTP_FR[status] ??
    `Une erreur inattendue s’est produite (code ${status}).`;

  if (data && typeof data === "object") {
    const brut = (data as { message?: unknown }).message;
    if (typeof brut === "string" && brut.trim()) {
      return traduireMessageTechnique(brut);
    }
    if (Array.isArray(brut)) {
      const messages = brut
        .filter((m): m is string => typeof m === "string" && m.trim().length > 0)
        .map((m) => traduireMessageTechnique(m));
      if (messages.length > 0) return messages.join(" • ");
    }

    const errField = (data as { error?: unknown }).error;
    if (typeof errField === "string" && MESSAGES_TECHNIQUES_FR[errField]) {
      return MESSAGES_TECHNIQUES_FR[errField];
    }
  }

  return repli;
}

/** Lit le corps JSON d'une réponse sans lever d'exception si la réponse n'est pas du JSON (ex. page HTML 502). */
export async function lireJsonOuNull<T = unknown>(
  res: Response,
): Promise<T | null> {
  if (res.status === 204) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Construit l'Error à lever pour une réponse HTTP non-2xx. */
export async function erreurDepuisReponseHttp(
  res: Response,
  messageParDefaut?: string,
): Promise<Error> {
  const data = await lireJsonOuNull(res);
  return new Error(extraireMessageDepuisReponse(data, res.status, messageParDefaut));
}

/** Normalise une exception inconnue en message français affichable. */
export function normaliserErreurAffichee(
  err: unknown,
  messageParDefaut: string,
): string {
  if (estErreurReseau(err)) return MESSAGE_RESEAU_FR;
  if (err instanceof Error && err.message) {
    return traduireMessageTechnique(err.message);
  }
  return messageParDefaut;
}
