import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsUUID } from 'class-validator';
import { RoleMembre } from '@prisma/client';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateClubMembreDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  @IsUUID()
  utilisateurId: string;

  @ApiProperty({ enum: RoleMembre, example: RoleMembre.MEMBRE })
  @IsEnum(RoleMembre)
  role: RoleMembre;
}
