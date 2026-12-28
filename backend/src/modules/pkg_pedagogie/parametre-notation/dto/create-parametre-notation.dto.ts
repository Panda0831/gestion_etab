import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';
import { ModeNotation, TypeEtablissement } from '@prisma/client';

export class CreateParametreNotationDto {
  @ApiProperty({ example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d' })
  @IsUUID()
  etablissementId: string;

  @ApiProperty({ enum: TypeEtablissement, example: TypeEtablissement.LYCEE })
  @IsEnum(TypeEtablissement)
  typeEtablissement: TypeEtablissement;

  @ApiPropertyOptional({ enum: ModeNotation, example: ModeNotation.DEFAUT })
  @IsEnum(ModeNotation)
  @IsOptional()
  mode?: ModeNotation;

  @ApiPropertyOptional({ example: { seuilRattrapage: 10 } })
  @IsObject()
  @IsOptional()
  regleCalcul?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 10 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  seuilRattrapage?: number;
}
