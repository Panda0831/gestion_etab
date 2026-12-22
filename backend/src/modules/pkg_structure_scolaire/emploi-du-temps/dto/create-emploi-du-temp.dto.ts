import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { JourSemaine } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateEmploiDuTempDto {
  @ApiProperty({ example: 'uuid-de-la-classe' })
  @IsUUID()
  @IsNotEmpty()
  classeId: string;

  @ApiProperty({ example: 'uuid-de-la-matiere' })
  @IsUUID()
  @IsNotEmpty()
  matiereId: string;

  @ApiPropertyOptional({ example: 'uuid-du-professeur' })
  @IsUUID()
  @IsOptional()
  professeurId?: string;

  @ApiProperty({ enum: JourSemaine, example: 'LUNDI' })
  @IsEnum(JourSemaine)
  jour: JourSemaine;

  @ApiProperty({ example: '08:00', description: 'Heure au format HH:mm' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'heureDebut doit être au format HH:mm',
  })
  heureDebut: string;

  @ApiProperty({ example: '10:00', description: 'Heure au format HH:mm' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'heureFin doit être au format HH:mm',
  })
  heureFin: string;

  @ApiPropertyOptional({ example: 'Salle 12' })
  @IsString()
  @MaxLength(50)
  @IsOptional()
  salle?: string;
}
