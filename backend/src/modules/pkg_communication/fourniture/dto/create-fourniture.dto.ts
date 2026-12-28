import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateFournitureDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid', description: 'Niveau scolaire concerné' })
  @IsUUID()
  @IsNotEmpty()
  niveauId: string;

  @ApiProperty({ example: 'Cahiers grands carreaux 200 pages', description: 'Intitulé de la fourniture' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nom: string;

  @ApiPropertyOptional({ example: 5, minimum: 1, default: 1, description: 'Quantité par élève' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  quantite?: number;

  @ApiPropertyOptional({ example: 'Couverture obligatoire', description: 'Précisions sur la fourniture' })
  @IsString()
  @IsOptional()
  description?: string;
}
