import { ApiProperty } from '@nestjs/swagger';
import { Periode } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class GenererBulletinsDto {
  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsUUID()
  classeId: string;

  @ApiProperty({ enum: Periode, example: Periode.TRIMESTRE })
  @IsEnum(Periode)
  periode: Periode;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  numeroPeriode: number;

  @ApiProperty({ example: '2026-2027' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @Matches(/^\d{4}-\d{4}$/, {
    message: 'anneeScolaire doit être au format AAAA-AAAA',
  })
  anneeScolaire: string;
}
