import { PickType } from '@nestjs/mapped-types';
import { CreateClubEvenementMembreDto } from './create-club-evenement-membre.dto';

export class UpdateClubEvenementMembreDto extends PickType(
  CreateClubEvenementMembreDto,
  ['role'] as const,
) {}
