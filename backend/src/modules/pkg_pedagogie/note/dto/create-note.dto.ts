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
  @ApiProperty({ example: 'uuid-evaluation' })
  @IsUUID()
  evaluationId: string;

  @ApiProperty({ example: 'uuid-eleve' })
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
