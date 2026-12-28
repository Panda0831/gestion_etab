import { PartialType } from '@nestjs/swagger';
import { CreateProfesseurMatiereDto } from './create-professeur-matiere.dto';

export class UpdateProfesseurMatiereDto extends PartialType(
  CreateProfesseurMatiereDto,
) {}
