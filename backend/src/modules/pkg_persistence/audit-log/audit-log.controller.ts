import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AuditLogService } from './audit-log.service';
import { CreateAuditLogDto } from './dto/create-audit-log.dto';
import { UpdateAuditLogDto } from './dto/update-audit-log.dto';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_AUDIT = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  utilisateurId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  action: 'TRANSACTION_VALIDE',
  entite: 'TransactionFinanciere',
  entiteId: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d',
  ancienneValeur: { statut: 'EN_ATTENTE' },
  nouvelleValeur: { statut: 'PAYE' },
  ipAdresse: '192.168.1.25',
  dateAction: '2026-12-28T10:00:00.000Z',
};

@ApiTags('Audit logs')
@Controller('audit-log')
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Enregistrer une entrée de journal d’audit' })
  @ApiCreeGenerique('Entrée d’audit créée', EXEMPLE_AUDIT)
  @ApiErreursCrud()
  create(@Body() createAuditLogDto: CreateAuditLogDto) {
    return this.auditLogService.create(createAuditLogDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter le journal d’audit' })
  @ApiOkResponse(ApiObjetGenerique('Entrées du journal', [EXEMPLE_AUDIT]))
  findAll() {
    return this.auditLogService.findAll();
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter une entrée du journal' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Entrée trouvée', EXEMPLE_AUDIT))
  @ApiErreursCrud({ notFound: 'Entrée d’audit introuvable' })
  findOne(@Param('id') id: string) {
    return this.auditLogService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Mettre à jour une entrée du journal' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Entrée mise à jour', EXEMPLE_AUDIT))
  @ApiErreursCrud({ notFound: 'Entrée d’audit introuvable' })
  update(
    @Param('id') id: string,
    @Body() updateAuditLogDto: UpdateAuditLogDto,
  ) {
    return this.auditLogService.update(id, updateAuditLogDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer une entrée du journal' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Entrée supprimée' })
  @ApiErreursCrud({ notFound: 'Entrée d’audit introuvable' })
  remove(@Param('id') id: string) {
    return this.auditLogService.remove(id);
  }
}
