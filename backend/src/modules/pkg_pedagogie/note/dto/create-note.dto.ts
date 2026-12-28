import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateNoteDto {
  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsUUID()
  evaluationId: string;

  @ApiProperty({ example: '2f4e6d8c-1a3b-4957-8675-4321fedcba98' })
  @IsUUID()
  eleveId: string;

  @ApiProperty({ example: 15.5, minimum: 0, maximum: 20 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  valeur: number;

  @ApiPropertyOptional({ example: 'Bon travail' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  appreciation?: string;
}
