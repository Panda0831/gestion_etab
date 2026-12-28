import { PartialType } from '@nestjs/swagger';
import { CreateCoursMediaDto } from './create-cours-media.dto';

export class UpdateCoursMediaDto extends PartialType(CreateCoursMediaDto) {}
