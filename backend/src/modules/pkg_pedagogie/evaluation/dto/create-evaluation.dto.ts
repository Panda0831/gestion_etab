import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeEvaluation, Periode } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateEvaluationDto {
  @ApiProperty({ example: '9a8b7c6d-5e4f-4321-8a9b-0c1d2e3f4a5b' })
  @IsUUID()
  matiereId: string;

  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsUUID()
  classeId: string;

  @ApiPropertyOptional({ description: "Déduit du token pour un professeur" })
  @IsOptional()
  @IsUUID()
  professeurId?: string;

  @ApiProperty({ example: 'Contrôle 1' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  titre: string;

  @ApiProperty({ enum: TypeEvaluation, example: TypeEvaluation.DEVOIR })
  @IsEnum(TypeEvaluation)
  type: TypeEvaluation;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  coefficient?: number;

  @ApiProperty({ enum: Periode, example: Periode.TRIMESTRE })
  @IsEnum(Periode)
  periode: Periode;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  numeroPeriode: number;

  @ApiProperty({ example: '2026-10-15' })
  @IsDateString()
  dateEvaluation: string;
}
