import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ModePaiement, TypeTransaction } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTransactionFinanciereDto {
  @ApiProperty({
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
    format: 'uuid',
    description: 'Identifiant de l’élève concerné',
  })
  @IsUUID()
  @IsNotEmpty()
  eleveId: string;

  @ApiProperty({ enum: TypeTransaction, example: TypeTransaction.ECOLAGE })
  @IsEnum(TypeTransaction)
  type: TypeTransaction;

  @ApiProperty({ example: 150000, description: 'Montant en Ariary' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Le montant doit être strictement positif' })
  montant: number;

  @ApiProperty({ enum: ModePaiement, example: ModePaiement.MOBILE_MONEY })
  @IsEnum(ModePaiement)
  mode: ModePaiement;

  @ApiPropertyOptional({
    example: 'MV-20261228-987654',
    description: 'Référence externe (Mobile Money, quittance bancaire…)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceTransaction?: string;

  @ApiPropertyOptional({ example: '2026-2027' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{4}$/, {
    message: 'L’année scolaire doit être au format AAAA-AAAA',
  })
  anneeScolaireReinscription?: string;
}
