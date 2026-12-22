import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';

export class CreateProfesseurMatiereDto {
  @ApiProperty({ example: 'uuid-du-professeur' })
  @IsUUID()
  @IsNotEmpty()
  professeurId: string;

  @ApiProperty({ example: 'uuid-de-la-matiere' })
  @IsUUID()
  @IsNotEmpty()
  matiereId: string;
}
