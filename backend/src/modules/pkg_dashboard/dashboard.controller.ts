import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Statistiques globales pour un établissement' })
  getStats(@Query('etablissementId') etablissementId?: string) {
    return this.dashboardService.getStats(etablissementId);
  }

  @Get('activities')
  @ApiOperation({ summary: 'Activités récentes pour un établissement' })
  getActivities(@Query('etablissementId') etablissementId?: string) {
    return this.dashboardService.getActivities(etablissementId);
  }

  @Get('events')
  @ApiOperation({ summary: 'Événements à venir pour un établissement' })
  getEvents(@Query('etablissementId') etablissementId?: string) {
    return this.dashboardService.getEvents(etablissementId);
  }
}
