import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateBulletinDetailDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid', description: 'Bulletin parent' })
  @IsUUID()
  @IsNotEmpty()
  bulletinId: string;

  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid', description: 'Note associée' })
  @IsUUID()
  @IsNotEmpty()
  noteId: string;

  @ApiPropertyOptional({ example: 14.5, minimum: 0, maximum: 20 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  @IsOptional()
  moyenneMatiere?: number;

  @ApiPropertyOptional({ example: 2, minimum: 0 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  coefficient?: number;
}
