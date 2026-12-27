import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateTransactionFinanciereDto } from './create-transaction-financiere.dto';

export class UpdateTransactionFinanciereDto extends PartialType(
  OmitType(CreateTransactionFinanciereDto, ['eleveId'] as const),
) {}
