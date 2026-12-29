import { Body, Controller, Get, Ip, Param, Post, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { RoleUtilisateur } from '@prisma/client';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { AuditLogService } from './audit-log.service';
import { CreateAuditLogDto } from './dto/create-audit-log.dto';
import { FiltresAuditLogDto } from './dto/filtres-audit-log.dto';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_UTILISATEUR_AUDIT = {
  id: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  nom: 'Rakoto',
  prenom: 'Naina',
  email: 'naina.rakoto@exemple.mg',
  role: 'DIRECTEUR',
  etablissementId: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d',
};

const EXEMPLE_AUDIT = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  utilisateurId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  action: 'PATCH /transaction-financiere/:id',
  entite: 'TransactionFinanciere',
  entiteId: '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  ancienneValeur: null,
  nouvelleValeur: { statut: 'PAYE' },
  ipAdresse: '192.168.1.25',
  dateAction: '2026-12-28T10:00:00.000Z',
  utilisateur: EXEMPLE_UTILISATEUR_AUDIT,
};

/**
 * Journal d'audit en lecture seule (et saisie manuelle ponctuelle par le directeur).
 * Les entrées sont immuables (pas de `PATCH` ni de `DELETE`), réservées au rôle `DIRECTEUR`
 * et strictement limitées à l'établissement du directeur connecté.
 */
@ApiTags('Audit logs')
@Controller('audit-log')
@Roles(RoleUtilisateur.DIRECTEUR)
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({
    summary:
      'Consigner manuellement une entrée de journal (directeur uniquement)',
    description:
      'Le champ `utilisateurId` est forcé à l’utilisateur connecté et `ipAdresse` à l’adresse IP de la requête. L’entrée créée est immuable.',
  })
  @ApiCreeGenerique('Entrée d’audit créée', EXEMPLE_AUDIT)
  @ApiErreursCrud()
  create(
    @Body() createAuditLogDto: CreateAuditLogDto,
    @CurrentUser() user: JwtPayload,
    @Ip() ip: string,
  ) {
    return this.auditLogService.create(createAuditLogDto, {
      utilisateurId: user?.sub ?? null,
      ipAdresse: ip || null,
    });
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({
    summary: 'Consulter le journal d’audit de son établissement',
    description:
      'Renvoie les entrées les plus récentes (500 maximum) liées aux utilisateurs de l’établissement du directeur connecté, sans jamais exposer de mot de passe.',
  })
  @ApiOkResponse(ApiObjetGenerique('Entrées du journal', [EXEMPLE_AUDIT]))
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() filtres: FiltresAuditLogDto,
  ) {
    return this.auditLogService.findAll(user.etablissementId, filtres ?? {});
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({
    summary: 'Consulter une entrée du journal de son établissement',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Entrée trouvée', EXEMPLE_AUDIT))
  @ApiErreursCrud({ notFound: 'Entrée d’audit introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.auditLogService.findOne(id, user.etablissementId);
  }
}
