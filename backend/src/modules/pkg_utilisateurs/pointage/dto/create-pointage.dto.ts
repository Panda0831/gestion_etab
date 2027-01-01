import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import { StatutPointage } from '@prisma/client';
import { transformerEntreeHeure } from '../pointage-heure.util';

const MESSAGE_HEURE_ARRIVEE =
  'L’heure d’arrivée doit être une heure valide (HH:mm)';
const MESSAGE_HEURE_DEPART =
  'L’heure de départ doit être une heure valide (HH:mm)';
const REGEX_HEURE_ISO_NORMALISEE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export class CreatePointageDto {
  @ApiProperty({ example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d' })
  @IsUUID()
  @IsNotEmpty()
  professeurId: string;

  @ApiProperty({
    example: '2027-01-04',
    description:
      'Date du pointage au format YYYY-MM-DD (ou ISO 8601), normalisée à minuit UTC',
  })
  @IsDateString()
  @IsNotEmpty()
  datePointage: string;

  @ApiPropertyOptional({
    example: '07:25',
    description:
      'Heure d’arrivée au format HH:mm (ou HH:mm:ss, ou datetime ISO 8601)',
  })
  @Transform(({ value }: { value: unknown }) => transformerEntreeHeure(value))
  @Matches(REGEX_HEURE_ISO_NORMALISEE, { message: MESSAGE_HEURE_ARRIVEE })
  @IsDateString({}, { message: MESSAGE_HEURE_ARRIVEE })
  @IsOptional()
  heureArrivee?: string;

  @ApiPropertyOptional({
    example: '16:30',
    description:
      'Heure de départ au format HH:mm (ou HH:mm:ss, ou datetime ISO 8601), postérieure ou égale à l’heure d’arrivée',
  })
  @Transform(({ value }: { value: unknown }) => transformerEntreeHeure(value))
  @Matches(REGEX_HEURE_ISO_NORMALISEE, { message: MESSAGE_HEURE_DEPART })
  @IsDateString({}, { message: MESSAGE_HEURE_DEPART })
  @IsOptional()
  heureDepart?: string;

  @ApiPropertyOptional({
    enum: StatutPointage,
    example: StatutPointage.PRESENT,
    description:
      'Statut de pointage (calculé automatiquement PRESENT/RETARD selon l’heure d’arrivée si non précisé)',
  })
  @IsEnum(StatutPointage)
  @IsOptional()
  statut?: StatutPointage;
}
