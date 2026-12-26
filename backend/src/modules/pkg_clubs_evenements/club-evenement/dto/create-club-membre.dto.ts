import { IsEnum, IsUUID } from 'class-validator';
import { RoleMembre } from '@prisma/client';

export class CreateClubMembreDto {
  @IsUUID()
  utilisateurId: string;

  @IsEnum(RoleMembre)
  role: RoleMembre;
}
