import { PartialType } from '@nestjs/swagger';
import { CreateServiceEmailDto } from './create-service_email.dto';

export class UpdateServiceEmailDto extends PartialType(CreateServiceEmailDto) {}
