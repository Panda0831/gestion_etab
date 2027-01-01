import { ApiPropertyOptional } from '@nestjs/swagger';
import { StatutPointage } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export const LIMITE_POINTAGE_DEFAUT = 20;
export const LIMITE_POINTAGE_MAX = 100;

export class QueryPointageDto {
  @ApiPropertyOptional({
    example: '2027-01-04',
    description: 'Filtrer sur une date précise (YYYY-MM-DD)',
  })
  @IsDateString()
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({
    example: '2027-01-01',
    description: 'Borne inférieure de période (incluse, YYYY-MM-DD)',
  })
  @IsDateString()
  @IsOptional()
  dateDebut?: string;

  @ApiPropertyOptional({
    example: '2027-01-31',
    description: 'Borne supérieure de période (incluse, YYYY-MM-DD)',
  })
  @IsDateString()
  @IsOptional()
  dateFin?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filtrer sur un professeur de l’établissement',
  })
  @IsUUID()
  @IsOptional()
  professeurId?: string;

  @ApiPropertyOptional({
    enum: StatutPointage,
    example: StatutPointage.RETARD,
    description: 'Filtrer sur un statut de pointage',
  })
  @IsEnum(StatutPointage)
  @IsOptional()
  statut?: StatutPointage;

  @ApiPropertyOptional({ example: 1, minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({
    example: LIMITE_POINTAGE_DEFAUT,
    minimum: 1,
    maximum: LIMITE_POINTAGE_MAX,
    default: LIMITE_POINTAGE_DEFAUT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIMITE_POINTAGE_MAX)
  @IsOptional()
  limit?: number;
}
