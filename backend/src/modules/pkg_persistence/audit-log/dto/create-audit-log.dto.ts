import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { EXEMPLE_UUID } from '../../../../common/swagger/api-error-response.dto';

export class CreateAuditLogDto {
  @ApiProperty({ example: 'NOTE_UPDATE', description: 'Action métier journalisée' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  action: string;

  @ApiProperty({ example: 'Note', description: 'Entité concernée par l’action' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  entite: string;

  @ApiPropertyOptional({ example: EXEMPLE_UUID, format: 'uuid', description: 'Utilisateur à l’origine de l’action' })
  @IsUUID()
  @IsOptional()
  utilisateurId?: string;

  @ApiPropertyOptional({ example: EXEMPLE_UUID, format: 'uuid', description: 'Identifiant de l’entité modifiée' })
  @IsUUID()
  @IsOptional()
  entiteId?: string;

  @ApiPropertyOptional({ example: { valeur: 12 }, description: 'Valeur avant modification' })
  @IsObject()
  @IsOptional()
  ancienneValeur?: Record<string, unknown>;

  @ApiPropertyOptional({ example: { valeur: 15 }, description: 'Valeur après modification' })
  @IsObject()
  @IsOptional()
  nouvelleValeur?: Record<string, unknown>;

  @ApiPropertyOptional({ example: '192.168.1.25' })
  @IsString()
  @MaxLength(45)
  @IsOptional()
  ipAdresse?: string;
}
