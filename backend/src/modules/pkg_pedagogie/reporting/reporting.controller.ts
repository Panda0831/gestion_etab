import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleUtilisateur } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { ReportingFiltersDto } from './dto/reporting-filters.dto';
import { ReportingService } from './reporting.service';

@ApiTags('Reporting pédagogique')
@Controller('reporting')
export class ReportingController {
  constructor(private readonly reportingService: ReportingService) {}

  @Get('pedagogie')
  @Roles(RoleUtilisateur.DIRECTEUR)
  @ApiOperation({
    summary:
      'Moyennes et taux de réussite par classe, matière et période (direction)',
  })
  getReport(
    @CurrentUser() user: JwtPayload,
    @Query() filters: ReportingFiltersDto,
  ) {
    return this.reportingService.getReport(user, filters);
  }
}
