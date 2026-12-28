import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateMessageAvecFichierDto {
  @ApiProperty({ example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d' })
  @IsUUID()
  discussionId: string;

  @ApiPropertyOptional({ example: 'Voir le document ci-joint' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  contenu?: string;
}
