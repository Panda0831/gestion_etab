import {
  IntersectionType,
  OmitType,
  PartialType,
  PickType,
} from '@nestjs/mapped-types';
import { CreateClubEvenementDto } from './create-club-evenement.dto';
import { CreateEvenementDto } from './create-evenement.dto';

export class UpdateClubEvenementDto extends IntersectionType(
  OmitType(CreateClubEvenementDto, ['membres', 'statut'] as const),
  PartialType(
    PickType(CreateEvenementDto, [
      'dateDebut',
      'dateFin',
      'lieu',
      'budgetEstime',
    ] as const),
  ),
) {}
