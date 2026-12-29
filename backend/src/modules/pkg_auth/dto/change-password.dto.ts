import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({
    example: 'AncienMotDePasse123!',
    description:
      'Mot de passe actuel du compte (vérifié par comparaison bcrypt avant tout changement)',
  })
  @IsString()
  @IsNotEmpty()
  motDePasseActuel: string;

  @ApiProperty({
    example: 'NouveauMotDePasse456!',
    description:
      'Nouveau mot de passe (minimum 6 caractères, différent du mot de passe actuel)',
    minLength: 6,
  })
  @IsString()
  @MinLength(6)
  @IsNotEmpty()
  nouveauMotDePasse: string;
}
