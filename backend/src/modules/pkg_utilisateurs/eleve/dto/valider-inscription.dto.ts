import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';

export class ValiderInscriptionDto {
  @ApiProperty({ example: 'uuid-classe', description: 'Classe d\'affectation' })
  @IsUUID()
  @IsNotEmpty()
  classeId: string;
}
