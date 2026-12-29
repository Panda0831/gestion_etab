import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class FiltresAuditLogDto {
  @ApiPropertyOptional({
    example: 'POST',
    description:
      'Filtre sur l’action journalisée (recherche partielle insensible à la casse)',
  })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  action?: string;

  @ApiPropertyOptional({
    example: 'Note',
    description:
      'Filtre sur l’entité concernée (recherche partielle insensible à la casse)',
  })
  @IsString()
  @MaxLength(50)
  @IsOptional()
  entite?: string;

  @ApiPropertyOptional({
    description: 'Filtrer sur l’UUID d’un utilisateur de l’établissement',
  })
  @IsString()
  @IsOptional()
  utilisateurId?: string;

  @ApiPropertyOptional({
    example: '2026-12-01T00:00:00.000Z',
    description: 'Date de début incluse (ISO 8601)',
  })
  @IsString()
  @IsOptional()
  dateDebut?: string;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59.999Z',
    description: 'Date de fin incluse (ISO 8601)',
  })
  @IsString()
  @IsOptional()
  dateFin?: string;
}
