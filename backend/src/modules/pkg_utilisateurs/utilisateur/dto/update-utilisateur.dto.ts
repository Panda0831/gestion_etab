import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

/**
 * Champs modifiables d'un compte utilisateur par la direction.
 *
 * `role`, `etablissementId` et `actif` sont volontairement absents :
 * - le rôle et l'établissement ne peuvent pas être modifiés par cette route ;
 * - l'activation / désactivation passe par `PATCH /utilisateur/:id/statut`.
 */
export class UpdateUtilisateurDto {
  @ApiPropertyOptional({
    example: 'jean.dupont@example.mg',
    description: 'Nouvelle adresse email (unique dans l’établissement)',
  })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({
    example: 'NouveauMotDePasse123!',
    description: 'Nouveau mot de passe (minimum 6 caractères)',
    minLength: 6,
  })
  @IsString()
  @MinLength(6)
  @IsOptional()
  motDePasse?: string;

  @ApiPropertyOptional({ example: 'Dupont', description: 'Nom' })
  @IsString()
  @IsOptional()
  nom?: string;

  @ApiPropertyOptional({ example: 'Jean', description: 'Prénom' })
  @IsString()
  @IsOptional()
  prenom?: string;

  @ApiPropertyOptional({
    example: '+261 34 11 222 33',
    description: 'Numéro de téléphone',
  })
  @IsString()
  @IsOptional()
  telephone?: string;
}
