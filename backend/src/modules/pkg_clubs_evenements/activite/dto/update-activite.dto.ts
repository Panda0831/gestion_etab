import { OmitType } from '@nestjs/mapped-types';
import { CreateActiviteDto } from './create-activite.dto';

export class UpdateActiviteDto extends OmitType(CreateActiviteDto, [
  'clubEvenementId',
] as const) {}
