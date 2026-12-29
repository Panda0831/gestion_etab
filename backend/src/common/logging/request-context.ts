import { AsyncLocalStorage } from 'async_hooks';

export interface ContexteRequete {
  requestId: string;
}

const stockageContexte = new AsyncLocalStorage<ContexteRequete>();

/**
 * Exécute `suite` dans un contexte asynchrone de requête portant `requestId`.
 * Toutes les opérations asynchrones lancées dans `suite` (services, Prisma, filtres…)
 * peuvent ensuite lire `getRequestId()` sans recevoir la requête en paramètre.
 */
export function executerAvecContexteRequete<T>(
  requestId: string,
  suite: () => T,
): T {
  return stockageContexte.run({ requestId }, suite);
}

/** Retourne l'identifiant de corrélation de la requête courante, ou `undefined` hors requête. */
export function getRequestId(): string | undefined {
  return stockageContexte.getStore()?.requestId;
}
