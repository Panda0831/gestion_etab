import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';

export class MotDePasseOublieDto {
  @ApiProperty({
    example: 'jean.dupont@example.com',
    description: 'Adresse email du compte pour lequel demander un lien',
  })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiPropertyOptional({
    example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d',
    description:
      "ID de l'établissement (utile si la même adresse email existe dans plusieurs établissements)",
  })
  @IsUUID()
  @IsOptional()
  etablissementId?: string;
}
