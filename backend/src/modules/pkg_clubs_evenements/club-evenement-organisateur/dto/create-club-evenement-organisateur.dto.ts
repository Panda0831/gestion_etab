import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateClubEvenementOrganisateurDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  @IsUUID()
  clubEvenementId: string;

  @ApiProperty({ example: '9a8b7c6d-5e4f-4321-8a9b-0c1d2e3f4a5b', format: 'uuid' })
  @IsUUID()
  utilisateurId: string;

  @ApiPropertyOptional({ example: 'Responsable logistique', maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  role?: string;
}
