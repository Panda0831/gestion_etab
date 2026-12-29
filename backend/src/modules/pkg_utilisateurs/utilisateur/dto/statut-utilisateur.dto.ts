import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class StatutUtilisateurDto {
  @ApiProperty({
    example: false,
    description:
      'Indique si le compte est actif (`true`) ou désactivé (`false`). Un compte désactivé ne peut plus se connecter.',
  })
  @IsBoolean()
  actif: boolean;
}
