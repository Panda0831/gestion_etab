import { PartialType } from '@nestjs/swagger';
import { CreateApiOrangeMoneyDto } from './create-api_orange_money.dto';

export class UpdateApiOrangeMoneyDto extends PartialType(
  CreateApiOrangeMoneyDto,
) {}
