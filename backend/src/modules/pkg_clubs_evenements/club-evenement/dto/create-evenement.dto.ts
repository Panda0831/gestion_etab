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
import { CreateEvenementOrganisateurDto } from './create-evenement-organisateur.dto';

export class CreateEvenementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nom: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsDateString()
  dateDebut: string;

  @IsDateString()
  dateFin: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  lieu?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  budgetEstime?: number;

  @IsOptional()
  @IsUUID()
  responsableId?: string;

  @IsOptional()
  @IsIn(['EN_PREPARATION', 'VALIDE'])
  statut?: 'EN_PREPARATION' | 'VALIDE';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateEvenementOrganisateurDto)
  organisateurs?: CreateEvenementOrganisateurDto[];
}
