import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeDiscussion } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateDiscussionDto {
  @ApiProperty({ example: 'Classe Terminale A' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nom: string;

  @ApiProperty({ enum: TypeDiscussion })
  @IsEnum(TypeDiscussion)
  type: TypeDiscussion;

  @ApiPropertyOptional({
    example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d',
    description:
      'Classe pour CLASSE, ClubEvenement pour CLUB/EVENEMENT, absent pour GENERAL',
  })
  @IsOptional()
  @IsUUID()
  referenceId?: string;

  @ApiPropertyOptional({ example: ['uuid-utilisateur'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  membreIds?: string[];
}
