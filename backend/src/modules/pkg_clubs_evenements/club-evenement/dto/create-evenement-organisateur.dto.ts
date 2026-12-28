import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateEvenementOrganisateurDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  @IsUUID()
  utilisateurId: string;

  @ApiPropertyOptional({ example: 'Trésorier', maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  role?: string;
}
