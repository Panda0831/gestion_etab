import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateNiveauDto {
  @ApiProperty({
    example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d',
    description: "ID de l'établissement",
  })
  @IsUUID()
  @IsNotEmpty()
  etablissementId: string;

  @ApiProperty({ example: 'Seconde', description: 'Nom du niveau' })
  @IsString()
  @IsNotEmpty()
  nom: string;

  @ApiPropertyOptional({ example: 'LYCEE', description: 'Cycle' })
  @IsString()
  @IsOptional()
  cycle?: string;

  @ApiPropertyOptional({ example: 1, description: 'Ordre' })
  @IsInt()
  @IsOptional()
  ordre?: number;
}
