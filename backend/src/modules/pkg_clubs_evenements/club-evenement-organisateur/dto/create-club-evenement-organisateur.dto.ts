import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateClubEvenementOrganisateurDto {
  @IsUUID()
  clubEvenementId: string;

  @IsUUID()
  utilisateurId: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  role?: string;
}
