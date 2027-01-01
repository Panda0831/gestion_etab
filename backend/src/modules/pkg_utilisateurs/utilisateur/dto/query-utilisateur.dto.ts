import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { RoleUtilisateur } from '@prisma/client';

function transformerRolesCsv(valeur: unknown): unknown {
  if (typeof valeur === 'string') {
    const roles = valeur
      .split(',')
      .map((r) => r.trim())
      .filter((r) => r.length > 0);
    return roles.length > 0 ? roles : undefined;
  }
  if (Array.isArray(valeur)) {
    const roles = valeur
      .flatMap((item) => (typeof item === 'string' ? item.split(',') : [item]))
      .map((r) => (typeof r === 'string' ? r.trim() : r))
      .filter((r) => r !== '');
    return roles.length > 0 ? roles : undefined;
  }
  return valeur;
}

function transformerBooleen(valeur: unknown): unknown {
  if (valeur === 'true' || valeur === true) return true;
  if (valeur === 'false' || valeur === false) return false;
  return valeur;
}

export class QueryUtilisateurDto {
  @ApiPropertyOptional({
    example: 'rakoto',
    maxLength: 100,
    description:
      'Recherche insensible à la casse sur le nom, le prénom, l’email ou le téléphone',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({
    enum: RoleUtilisateur,
    example: RoleUtilisateur.PROFESSEUR,
    description: 'Filtrer sur un seul rôle',
  })
  @IsEnum(RoleUtilisateur)
  @IsOptional()
  role?: RoleUtilisateur;

  @ApiPropertyOptional({
    example: 'PROFESSEUR,SECRETAIRE',
    description:
      'Filtrer sur plusieurs rôles séparés par une virgule (prioritaire sur `role`)',
  })
  @Transform(({ value }: { value: unknown }) => transformerRolesCsv(value))
  @IsArray()
  @IsEnum(RoleUtilisateur, { each: true })
  @IsOptional()
  roles?: RoleUtilisateur[];

  @ApiPropertyOptional({
    example: true,
    description:
      'Filtrer sur les comptes actifs (`true`) ou désactivés (`false`)',
  })
  @Transform(({ value }: { value: unknown }) => transformerBooleen(value))
  @IsBoolean()
  @IsOptional()
  actif?: boolean;
}
