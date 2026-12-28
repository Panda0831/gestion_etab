import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Format standardisé des erreurs de l'API.
 * Partagé par les décorateurs Swagger et le filtre d'exception global.
 */
export class ApiErrorResponseDto {
  @ApiProperty({ example: 400, description: 'Code de statut HTTP' })
  statusCode: number;

  @ApiProperty({
    description:
      'Message d’erreur lisible en français (chaîne ou liste de messages de validation)',
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Le montant doit être strictement positif',
  })
  message: string | string[];

  @ApiProperty({ example: 'Bad Request', description: 'Libellé HTTP de l’erreur' })
  error: string;

  @ApiProperty({
    example: '2026-12-28T10:30:00.000Z',
    description: 'Horodatage ISO 8601 de l’erreur',
  })
  timestamp: string;

  @ApiProperty({
    example: '/transaction-financiere',
    description: 'Chemin de la requête ayant provoqué l’erreur',
  })
  path: string;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'Identifiant de corrélation de la requête (journalisation)',
  })
  requestId?: string;
}

export const EXEMPLE_UUID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
export const EXEMPLE_UUID_2 = '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b';
