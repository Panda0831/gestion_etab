import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeMedia } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateCoursMediaDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid', description: 'Cours auquel rattacher le média' })
  @IsUUID()
  @IsNotEmpty()
  coursId: string;

  @ApiProperty({ example: 'support-cours-chapitre-3.pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nomFichier: string;

  @ApiProperty({ enum: TypeMedia, example: TypeMedia.PDF })
  @IsEnum(TypeMedia)
  type: TypeMedia;

  @ApiProperty({
    example: 'http://localhost:9000/cours/cours/abc/chapitre-3.pdf',
    description: 'URL publique du fichier dans le stockage MinIO',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  url: string;

  @ApiPropertyOptional({
    example: 245678,
    minimum: 0,
    description: 'Taille du fichier en octets',
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @IsOptional()
  taille?: number;
}
