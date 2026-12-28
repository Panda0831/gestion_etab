import { PartialType } from '@nestjs/swagger';
import { CreateServiceMinIoS3Dto } from './create-service_min-io_s3.dto';

export class UpdateServiceMinIoS3Dto extends PartialType(
  CreateServiceMinIoS3Dto,
) {}
