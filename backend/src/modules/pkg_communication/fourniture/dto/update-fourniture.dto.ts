import { PartialType } from '@nestjs/swagger';
import { CreateFournitureDto } from './create-fourniture.dto';

export class UpdateFournitureDto extends PartialType(CreateFournitureDto) {}
