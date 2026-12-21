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
  @ApiProperty({ example: 'uuid-etablissement' })
  @IsUUID()
  etablissementId: string;

  @ApiProperty({ enum: TypeEtablissement, example: TypeEtablissement.LYCEE })
  @IsEnum(TypeEtablissement)
  typeEtablissement: TypeEtablissement;

  @ApiProperty({ enum: ModeNotation, example: ModeNotation.DEFAUT })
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
