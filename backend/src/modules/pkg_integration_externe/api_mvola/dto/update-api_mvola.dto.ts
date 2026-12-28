import { PartialType } from '@nestjs/swagger';
import { CreateApiMvolaDto } from './create-api_mvola.dto';

export class UpdateApiMvolaDto extends PartialType(CreateApiMvolaDto) {}
