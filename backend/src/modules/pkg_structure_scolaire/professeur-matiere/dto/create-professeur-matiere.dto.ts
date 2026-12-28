import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';

export class CreateProfesseurMatiereDto {
  @ApiProperty({ example: '2f4e6d8c-1a3b-4957-8675-4321fedcba98' })
  @IsUUID()
  @IsNotEmpty()
  professeurId: string;

  @ApiProperty({ example: '2f4e6d8c-1a3b-4957-8675-4321fedcba98' })
  @IsUUID()
  @IsNotEmpty()
  matiereId: string;
}
