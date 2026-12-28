import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateClasseDto {
  @ApiProperty({ example: '9a8b7c6d-5e4f-4321-8a9b-0c1d2e3f4a5b' })
  @IsUUID()
  @IsNotEmpty()
  niveauId: string;

  @ApiProperty({ example: 'Terminale A' })
  @IsString()
  @IsNotEmpty()
  nom: string;

  @ApiProperty({ example: '2026-2027' })
  @IsString()
  @IsNotEmpty()
  anneeScolaire: string;

  @ApiPropertyOptional({ example: 32, default: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  effectif?: number;
}
