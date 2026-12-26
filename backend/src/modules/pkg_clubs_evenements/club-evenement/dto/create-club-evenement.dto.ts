import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CreateClubMembreDto } from './create-club-membre.dto';

export class CreateClubEvenementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nom: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsUUID()
  responsableId: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateClubMembreDto)
  membres?: CreateClubMembreDto[];

  @IsOptional()
  @IsIn(['EN_PREPARATION', 'VALIDE'])
  statut?: 'EN_PREPARATION' | 'VALIDE';
}
