import { OmitType } from '@nestjs/mapped-types';
import { CreateClubEvenementDto } from './create-club-evenement.dto';

export class UpdateClubEvenementDto extends OmitType(CreateClubEvenementDto, [
  'membres',
  'statut',
] as const) {}
