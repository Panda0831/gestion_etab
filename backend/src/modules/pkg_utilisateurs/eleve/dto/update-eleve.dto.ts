import { PartialType } from '@nestjs/mapped-types';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CreateEleveDto } from './create-eleve.dto';

export class UpdateEleveDto extends PartialType(CreateEleveDto) {
  @ApiPropertyOptional({ description: 'Motif du refus d\'inscription' })
  @IsString()
  @IsOptional()
  motifRefus?: string;
}
