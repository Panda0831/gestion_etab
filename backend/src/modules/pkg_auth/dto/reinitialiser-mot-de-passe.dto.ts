import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ReinitialiserMotDePasseDto {
  @ApiProperty({
    description:
      'Jeton de réinitialisation reçu (valide 30 minutes, à usage unique, lié au mot de passe actuel)',
    maxLength: 1024,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  token: string;

  @ApiProperty({
    example: 'NouveauMotDePasse456!',
    description: 'Nouveau mot de passe (minimum 6 caractères)',
    minLength: 6,
  })
  @IsString()
  @MinLength(6)
  @IsNotEmpty()
  nouveauMotDePasse: string;
}
