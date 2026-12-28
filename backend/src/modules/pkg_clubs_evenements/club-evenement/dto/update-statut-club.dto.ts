import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateStatutClubDto {
  @ApiProperty({ enum: ['VALIDE', 'ANNULE'], example: 'VALIDE' })
  @IsIn(['VALIDE', 'ANNULE'])
  statut: 'VALIDE' | 'ANNULE';
}
