import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateMessageDto {
  @ApiProperty({ example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d' })
  @IsUUID()
  discussionId: string;

  @ApiProperty({ example: 'Bonjour à tous !' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  contenu: string;
}
