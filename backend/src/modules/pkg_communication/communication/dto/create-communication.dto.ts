import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  SousTypeCommunication,
  TypeCommunication,
} from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateCommunicationDto {
  @ApiProperty({ enum: TypeCommunication, example: TypeCommunication.ANNONCE })
  @IsEnum(TypeCommunication)
  type: TypeCommunication;

  @ApiPropertyOptional({
    enum: SousTypeCommunication,
    example: SousTypeCommunication.GENERALE,
  })
  @IsOptional()
  @IsEnum(SousTypeCommunication)
  sousType?: SousTypeCommunication;

  @ApiProperty({ example: 'Rentrée scolaire' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  titre: string;

  @ApiPropertyOptional({ example: 'Les cours débutent le 8 septembre.' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  contenu?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  visiblePublic?: boolean;

  @ApiPropertyOptional({ example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b' })
  @IsOptional()
  @IsUUID()
  destinataireId?: string;
}
