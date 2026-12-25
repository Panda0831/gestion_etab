import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateMessageAvecFichierDto {
  @ApiProperty({ example: 'uuid-discussion' })
  @IsUUID()
  discussionId: string;

  @ApiPropertyOptional({ example: 'Voir le document ci-joint' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  contenu?: string;
}
