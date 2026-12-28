import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';
import { CreateEvenementOrganisateurDto } from './create-evenement-organisateur.dto';

export class CreateEvenementDto {
  @ApiProperty({ example: 'Journée portes ouvertes 2027', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nom: string;

  @ApiPropertyOptional({ example: 'Présentation des filières et ateliers au grand public' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: '2027-02-12T08:00:00.000Z' })
  @IsDateString()
  dateDebut: string;

  @ApiProperty({ example: '2027-02-12T17:00:00.000Z' })
  @IsDateString()
  dateFin: string;

  @ApiPropertyOptional({ example: 'Campus principal' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  lieu?: string;

  @ApiPropertyOptional({ example: 2500000, minimum: 0, description: 'Budget estimé en Ariary' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  budgetEstime?: number;

  @ApiPropertyOptional({ example: EXEMPLE_UUID, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsableId?: string;

  @ApiPropertyOptional({ enum: ['EN_PREPARATION', 'VALIDE'], example: 'EN_PREPARATION' })
  @IsOptional()
  @IsIn(['EN_PREPARATION', 'VALIDE'])
  statut?: 'EN_PREPARATION' | 'VALIDE';

  @ApiPropertyOptional({ type: () => [CreateEvenementOrganisateurDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateEvenementOrganisateurDto)
  organisateurs?: CreateEvenementOrganisateurDto[];
}
