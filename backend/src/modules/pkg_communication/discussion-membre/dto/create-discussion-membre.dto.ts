import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateDiscussionMembreDto {
  @ApiProperty({ example: 'uuid-utilisateur' })
  @IsUUID()
  utilisateurId: string;
}
