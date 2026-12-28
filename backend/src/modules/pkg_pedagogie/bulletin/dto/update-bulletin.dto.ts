import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateBulletinDto {
  @ApiPropertyOptional({ example: 14.25, minimum: 0, maximum: 20, description: 'Moyenne générale sur 20' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  @IsOptional()
  moyenneGenerale?: number;

  @ApiPropertyOptional({ example: 2, minimum: 1, description: 'Rang dans la classe' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  rang?: number;

  @ApiPropertyOptional({ example: 'Bien', maxLength: 50 })
  @IsString()
  @MaxLength(50)
  @IsOptional()
  mention?: string;

  @ApiPropertyOptional({ example: 'http://localhost:9000/cours/bulletins/b1.pdf', maxLength: 500 })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  fichierPdf?: string;
}
