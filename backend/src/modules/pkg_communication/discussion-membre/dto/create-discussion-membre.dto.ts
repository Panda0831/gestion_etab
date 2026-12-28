import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateDiscussionMembreDto {
  @ApiProperty({ example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b' })
  @IsUUID()
  utilisateurId: string;
}
