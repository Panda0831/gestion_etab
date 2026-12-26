import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { RoleMembre } from '@prisma/client';

export class CreateClubEvenementMembreDto {
  @IsUUID()
  clubEvenementId: string;

  @IsUUID()
  utilisateurId: string;

  @IsEnum(RoleMembre)
  @IsOptional()
  role?: RoleMembre;
}
