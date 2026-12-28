import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { RoleMembre } from '@prisma/client';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateClubEvenementMembreDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  @IsUUID()
  clubEvenementId: string;

  @ApiProperty({ example: '9a8b7c6d-5e4f-4321-8a9b-0c1d2e3f4a5b', format: 'uuid' })
  @IsUUID()
  utilisateurId: string;

  @ApiPropertyOptional({ enum: RoleMembre, example: RoleMembre.MEMBRE })
  @IsEnum(RoleMembre)
  @IsOptional()
  role?: RoleMembre;
}
