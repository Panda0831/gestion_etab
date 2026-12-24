import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateMessageDto {
  @ApiPropertyOptional({ example: 'Message corrigé' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  contenu?: string;
}
