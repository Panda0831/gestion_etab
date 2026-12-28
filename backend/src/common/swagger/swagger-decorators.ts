import { applyDecorators, Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiErrorResponseDto, EXEMPLE_UUID } from './api-error-response.dto';

const exempleErreur = (statusCode: number, message: string, error: string) => ({
  example: {
    statusCode,
    message,
    error,
    timestamp: '2026-12-28T10:30:00.000Z',
    path: '/ressource',
  },
});

/** Documente l'authentification Bearer JWT et les erreurs 401 / 403. */
export function ApiSecurise() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiUnauthorizedResponse({
      type: ApiErrorResponseDto,
      description: 'Jeton JWT manquant, invalide ou expiré',
      content: {
        'application/json': exempleErreur(401, 'Token manquant', 'Unauthorized'),
      },
    }),
    ApiForbiddenResponse({
      type: ApiErrorResponseDto,
      description: 'Le rôle de l’utilisateur ne permet pas cette action',
      content: {
        'application/json': exempleErreur(
          403,
          'Accès réservé aux rôles : DIRECTEUR, SECRETAIRE',
          'Forbidden',
        ),
      },
    }),
  );
}

/** Documente les erreurs 400, 404 et 409 courantes sur les routes CRUD. */
export function ApiErreursCrud(options?: {
  notFound?: string;
  conflict?: string;
}) {
  return applyDecorators(
    ApiBadRequestResponse({
      type: ApiErrorResponseDto,
      description:
        'Données invalides (échec de validation du corps ou des paramètres)',
      content: {
        'application/json': {
          example: {
            statusCode: 400,
            message: [
              'L’adresse email doit être une adresse email valide',
              'Le montant doit être strictement positif',
            ],
            error: 'Bad Request',
            timestamp: '2026-12-28T10:30:00.000Z',
            path: '/ressource',
          },
        },
      },
    }),
    ...(options?.notFound !== undefined
      ? [
          ApiNotFoundResponse({
            type: ApiErrorResponseDto,
            description: options.notFound || 'Ressource introuvable',
            content: {
              'application/json': exempleErreur(
                404,
                options.notFound || 'Ressource introuvable',
                'Not Found',
              ),
            },
          }),
        ]
      : []),
    ...(options?.conflict
      ? [
          ApiConflictResponse({
            type: ApiErrorResponseDto,
            description: options.conflict,
            content: {
              'application/json': exempleErreur(
                409,
                options.conflict,
                'Conflict',
              ),
            },
          }),
        ]
      : []),
  );
}

/** Réponse 200 contenant un objet du type donné. */
export function ApiReponseObjet(modele: Type, description = 'Opération réussie') {
  return applyDecorators(
    ApiOkResponse({ description, type: modele }),
  );
}

/** Réponse 200 contenant un tableau d'objets du type donné. */
export function ApiListeDe(modele: Type, description = 'Liste récupérée') {
  return applyDecorators(
    ApiExtraModels(modele),
    ApiOkResponse({
      description,
      schema: {
        type: 'array',
        items: { $ref: getSchemaPath(modele) },
      },
    }),
  );
}

/** Réponse 201 contenant l'objet créé. */
export function ApiCreeObjet(modele: Type, description = 'Ressource créée') {
  return applyDecorators(
    ApiCreatedResponse({ description, type: modele }),
  );
}

/** Exemple JSON générique pour les ressources sans DTO de réponse dédié. */
export function ApiObjetGenerique(description: string, exemple: unknown) {
  return {
    description,
    content: {
      'application/json': {
        example: exemple,
      },
    },
  };
}

/** Réponse 201 contenant un objet JSON décrit par un exemple. */
export function ApiCreeGenerique(description: string, exemple: unknown) {
  return applyDecorators(
    ApiCreatedResponse({
      description,
      content: {
        'application/json': {
          example: exemple,
        },
      },
    }),
  );
}

export const EXEMPLE_PARAM_ID = {
  name: 'id',
  description: 'Identifiant unique (UUID) de la ressource',
  example: EXEMPLE_UUID,
  format: 'uuid' as const,
};
