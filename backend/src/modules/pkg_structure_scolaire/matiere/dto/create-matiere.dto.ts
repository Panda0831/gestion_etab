import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateMatiereDto {
  @ApiProperty({ example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d' })
  @IsUUID()
  @IsNotEmpty()
  etablissementId: string;

  @ApiProperty({ example: 'Mathématiques' })
  @IsString()
  @IsNotEmpty()
  nom: string;

  @ApiPropertyOptional({ example: 'MATH' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ example: 2, default: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  coefficient?: number;
}
