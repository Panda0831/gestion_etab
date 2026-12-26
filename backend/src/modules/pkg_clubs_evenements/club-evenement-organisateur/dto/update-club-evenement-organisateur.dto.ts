import { PickType } from '@nestjs/mapped-types';
import { CreateClubEvenementOrganisateurDto } from './create-club-evenement-organisateur.dto';

export class UpdateClubEvenementOrganisateurDto extends PickType(
  CreateClubEvenementOrganisateurDto,
  ['role'] as const,
) {}
