import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Champs que l'utilisateur connecté peut modifier sur son propre profil.
 *
 * `email`, `role`, `etablissementId`, `motDePasse` et `actif` sont volontairement absents :
 * ils sont supprimés par la whitelist globale et ignorés par le service.
 */
export class UpdateProfilDto {
  @ApiPropertyOptional({
    example: 'Rakoto',
    description: 'Nom de famille',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsOptional()
  nom?: string;

  @ApiPropertyOptional({
    example: 'Jean',
    description: 'Prénom',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsOptional()
  prenom?: string;

  @ApiPropertyOptional({
    example: '+261 34 11 222 33',
    description:
      'Numéro de téléphone (une chaîne vide efface le numéro enregistré)',
    maxLength: 30,
    nullable: true,
  })
  @IsString()
  @MaxLength(30)
  @IsOptional()
  telephone?: string;
}
