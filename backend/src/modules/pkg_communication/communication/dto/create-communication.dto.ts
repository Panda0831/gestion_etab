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

  @ApiPropertyOptional({ example: 'uuid-utilisateur' })
  @IsOptional()
  @IsUUID()
  destinataireId?: string;
}
