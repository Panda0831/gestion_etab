import { OmitType, PartialType } from '@nestjs/swagger';
import { CreatePointageDto } from './create-pointage.dto';

/**
 * Mise à jour d'un pointage existant : `professeurId` n'est pas modifiable
 * (le pointage reste rattaché au même enseignant).
 */
export class UpdatePointageDto extends OmitType(
  PartialType(CreatePointageDto),
  ['professeurId'],
) {}
