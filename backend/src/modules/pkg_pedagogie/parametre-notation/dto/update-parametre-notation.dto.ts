import { PartialType } from '@nestjs/swagger';
import { CreateParametreNotationDto } from './create-parametre-notation.dto';

export class UpdateParametreNotationDto extends PartialType(
  CreateParametreNotationDto,
) {}
