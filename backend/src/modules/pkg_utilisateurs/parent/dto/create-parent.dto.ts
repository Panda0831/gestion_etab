import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateParentDto {
  @ApiProperty({
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
    description: "ID de l'utilisateur parent",
  })
  @IsUUID()
  @IsNotEmpty()
  utilisateurId: string;

  @ApiPropertyOptional({
    example: 'Commerçant',
    description: 'Profession du parent',
  })
  @IsOptional()
  @IsString()
  profession?: string;
}
