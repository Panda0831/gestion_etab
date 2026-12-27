import { ApiProperty } from '@nestjs/swagger';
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
  @ApiProperty({ description: 'Identifiant de l’élève concerné' })
  @IsUUID()
  @IsNotEmpty()
  eleveId: string;

  @ApiProperty({ enum: TypeTransaction })
  @IsEnum(TypeTransaction)
  type: TypeTransaction;

  @ApiProperty({ example: 150000, description: 'Montant en Ariary' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Le montant doit être strictement positif' })
  montant: number;

  @ApiProperty({ enum: ModePaiement })
  @IsEnum(ModePaiement)
  mode: ModePaiement;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceTransaction?: string;

  @ApiProperty({ required: false, example: '2026-2027' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{4}$/, {
    message: 'L’année scolaire doit être au format AAAA-AAAA',
  })
  anneeScolaireReinscription?: string;
}
