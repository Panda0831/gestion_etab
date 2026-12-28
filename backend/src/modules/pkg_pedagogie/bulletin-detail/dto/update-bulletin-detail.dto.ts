import { PartialType } from '@nestjs/swagger';
import { CreateBulletinDetailDto } from './create-bulletin-detail.dto';

export class UpdateBulletinDetailDto extends PartialType(
  CreateBulletinDetailDto,
) {}
