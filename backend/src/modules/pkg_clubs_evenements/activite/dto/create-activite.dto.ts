import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateActiviteDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid', description: 'Club ou événement porteur' })
  @IsUUID()
  clubEvenementId: string;

  @ApiProperty({ example: 'Séance d’entraînement inter-classes' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  titre: string;

  @ApiPropertyOptional({ example: 'Match amical préparatoire au tournoi scolaire' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: '2026-10-15T14:00:00.000Z' })
  @IsDateString()
  dateActivite: string;

  @ApiPropertyOptional({ example: 'Terrain principal' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  lieu?: string;
}
