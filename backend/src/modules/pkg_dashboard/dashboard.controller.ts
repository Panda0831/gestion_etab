import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import {
  ApiObjetGenerique,
  ApiSecurise,
} from '../../common/swagger/swagger-decorators';

const ETAB_QUERY = {
  name: 'etablissementId',
  required: false,
  format: 'uuid' as const,
  description: 'Identifiant de l’établissement (déduit du contexte si omis)',
  example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
};

@ApiTags('Dashboard')
@Controller('dashboard')
@ApiSecurise()
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Statistiques globales pour un établissement' })
  @ApiQuery(ETAB_QUERY)
  @ApiOkResponse(
    ApiObjetGenerique('Indicateurs clés de l’établissement', {
      totalEleves: 245,
      totalProfesseurs: 28,
      totalClasses: 14,
      tauxAbsenteisme: 3.4,
      demandesEnAttente: 6,
    }),
  )
  getStats(@Query('etablissementId') etablissementId?: string) {
    return this.dashboardService.getStats(etablissementId);
  }

  @Get('activities')
  @ApiOperation({ summary: 'Activités récentes pour un établissement' })
  @ApiQuery(ETAB_QUERY)
  @ApiOkResponse(
    ApiObjetGenerique('Fil chronologique des dernières activités', [
      {
        id: 'insc-3fa85f64',
        type: 'inscription',
        message: 'Inscription de Marie Rasoanaivo',
        date: '2026-12-28T09:15:00.000Z',
      },
      {
        id: 'note-7b9e8d21',
        type: 'note',
        message: 'Note 15.5 pour Jean Rakoto',
        date: '2026-12-27T14:30:00.000Z',
      },
    ]),
  )
  getActivities(@Query('etablissementId') etablissementId?: string) {
    return this.dashboardService.getActivities(etablissementId);
  }

  @Get('events')
  @ApiOperation({ summary: 'Événements à venir pour un établissement' })
  @ApiQuery(ETAB_QUERY)
  @ApiOkResponse(
    ApiObjetGenerique('Prochains clubs et événements', [
      {
        id: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
        nom: 'Concours de sciences',
        description: 'Épreuves inter-classes',
        dateDebut: '2027-02-15T08:00:00.000Z',
        dateFin: '2027-02-15T17:00:00.000Z',
        lieu: 'Salle polyvalente',
      },
    ]),
  )
  getEvents(@Query('etablissementId') etablissementId?: string) {
    return this.dashboardService.getEvents(etablissementId);
  }
}
