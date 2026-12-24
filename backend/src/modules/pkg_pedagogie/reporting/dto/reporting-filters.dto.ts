import { ApiPropertyOptional } from '@nestjs/swagger';
import { Periode } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';

export class ReportingFiltersDto {
  @ApiPropertyOptional({ example: 'uuid-classe' })
  @IsOptional()
  @IsUUID()
  classeId?: string;

  @ApiPropertyOptional({ example: 'uuid-matiere' })
  @IsOptional()
  @IsUUID()
  matiereId?: string;

  @ApiPropertyOptional({ enum: Periode })
  @IsOptional()
  @IsEnum(Periode)
  periode?: Periode;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  numeroPeriode?: number;

  @ApiPropertyOptional({ example: '2026-2027' })
  @IsOptional()
  @Matches(/^\d{4}-\d{4}$/, {
    message: 'anneeScolaire doit être au format AAAA-AAAA',
  })
  anneeScolaire?: string;
}
