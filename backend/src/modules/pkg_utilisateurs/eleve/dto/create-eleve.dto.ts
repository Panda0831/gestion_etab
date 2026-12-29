import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { Sexe, StatutInscription } from '@prisma/client';

export class CreateEleveDto {
  @ApiProperty({ example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b' })
  @IsUUID()
  @IsNotEmpty()
  utilisateurId: string;

  @ApiPropertyOptional({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsUUID()
  @IsOptional()
  classeId?: string;

  @ApiPropertyOptional({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsUUID()
  @IsOptional()
  parentId?: string;

  @ApiPropertyOptional({
    example: 'MAT-2026-00125',
    description:
      'Matricule attribué automatiquement par le serveur (toute valeur transmise est ignorée à la création publique)',
  })
  @IsString()
  @IsOptional()
  matricule?: string;

  @ApiPropertyOptional({ example: '2010-05-20' })
  @IsDateString()
  @IsOptional()
  dateNaissance?: string;

  @ApiPropertyOptional({ example: 'Antananarivo' })
  @IsString()
  @IsOptional()
  lieuNaissance?: string;

  @ApiPropertyOptional({ enum: Sexe, example: Sexe.F })
  @IsEnum(Sexe)
  @IsOptional()
  sexe?: Sexe;

  @ApiPropertyOptional({
    enum: StatutInscription,
    example: StatutInscription.INSCRIT,
  })
  @IsEnum(StatutInscription)
  @IsOptional()
  statutInscription?: StatutInscription;
}
