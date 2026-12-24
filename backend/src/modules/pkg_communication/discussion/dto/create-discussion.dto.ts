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
    example: 'uuid-classe-ou-club-evenement',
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
