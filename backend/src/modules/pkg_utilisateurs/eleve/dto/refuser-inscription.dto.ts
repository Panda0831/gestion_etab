import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RefuserInscriptionDto {
  @ApiProperty({
    example: 'Pièce justificative manquante : acte de naissance non fourni',
    description:
      'Motif du refus d’admission (obligatoire, maximum 1000 caractères)',
    maxLength: 1000,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  motif: string;
}
