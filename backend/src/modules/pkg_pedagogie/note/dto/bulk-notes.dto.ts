import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class NoteSaisieDto {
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

export class BulkNotesDto {
  @ApiProperty({ example: 'uuid-evaluation' })
  @IsUUID()
  evaluationId: string;

  @ApiProperty({ type: [NoteSaisieDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => NoteSaisieDto)
  notes: NoteSaisieDto[];
}
