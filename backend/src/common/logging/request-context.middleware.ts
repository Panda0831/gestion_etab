import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { EN_TETE_REQUEST_ID, resoudreRequestId } from './logging.config';
import { executerAvecContexteRequete } from './request-context';

/**
 * Alimente `AsyncLocalStorage` avec l'identifiant de corrélation de la requête
 * (celui de `pino-http` s'il est déjà posé) et garantit l'en-tête `X-Request-Id` en réponse.
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const idPino = typeof req.id === 'string' ? req.id : undefined;
    const entrant = req.headers['x-request-id'];
    const requestId =
      idPino ??
      resoudreRequestId(Array.isArray(entrant) ? entrant[0] : entrant);

    if (!req.id) {
      req.id = requestId;
    }
    if (!res.getHeader(EN_TETE_REQUEST_ID)) {
      res.setHeader(EN_TETE_REQUEST_ID, requestId);
    }

    executerAvecContexteRequete(requestId, () => next());
  }
}
