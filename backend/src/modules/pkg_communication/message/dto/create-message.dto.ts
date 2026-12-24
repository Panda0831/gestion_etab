import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateMessageDto {
  @ApiProperty({ example: 'uuid-discussion' })
  @IsUUID()
  discussionId: string;

  @ApiProperty({ example: 'Bonjour à tous !' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  contenu: string;
}
