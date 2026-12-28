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
  @ApiPropertyOptional({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsOptional()
  @IsUUID()
  classeId?: string;

  @ApiPropertyOptional({ example: '9a8b7c6d-5e4f-4321-8a9b-0c1d2e3f4a5b' })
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
