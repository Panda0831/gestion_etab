import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';
import { CreateClubMembreDto } from './create-club-membre.dto';

export class CreateClubEvenementDto {
  @ApiProperty({ example: 'Club de Robotique', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nom: string;

  @ApiPropertyOptional({ example: 'Conception de robots et compétitions de sciences' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid', description: 'Utilisateur responsable du club' })
  @IsUUID()
  responsableId: string;

  @ApiPropertyOptional({ type: () => [CreateClubMembreDto], description: 'Membres initiaux (100 max)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateClubMembreDto)
  membres?: CreateClubMembreDto[];

  @ApiPropertyOptional({ enum: ['EN_PREPARATION', 'VALIDE'], example: 'EN_PREPARATION' })
  @IsOptional()
  @IsIn(['EN_PREPARATION', 'VALIDE'])
  statut?: 'EN_PREPARATION' | 'VALIDE';
}
