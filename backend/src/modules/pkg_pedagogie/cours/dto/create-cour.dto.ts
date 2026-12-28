import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeCours } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateCourDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid', description: 'Classe destinataire du cours' })
  @IsUUID()
  classeId: string;

  @ApiProperty({ example: '9a8b7c6d-5e4f-4321-8a9b-0c1d2e3f4a5b', format: 'uuid', description: 'Matière enseignée' })
  @IsUUID()
  matiereId: string;

  @ApiProperty({ example: 'Les équations du second degré', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  titre: string;

  @ApiPropertyOptional({ example: 'Cours complet avec méthodes de résolution et exercices corrigés.' })
  @IsOptional()
  @IsString()
  contenu?: string;

  @ApiProperty({ enum: TypeCours, example: TypeCours.COURS, description: 'Type de contenu pédagogique' })
  @IsEnum(TypeCours)
  type: TypeCours;
}
