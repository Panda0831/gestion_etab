import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JourSemaine, RoleUtilisateur } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { CreateEmploiDuTempDto } from './dto/create-emploi-du-temp.dto';
import { UpdateEmploiDuTempDto } from './dto/update-emploi-du-temp.dto';
import { EmploiDuTempsService } from './emploi-du-temps.service';

@ApiTags('Emploi du temps')
@Controller('emploi-du-temps')
export class EmploiDuTempsController {
  constructor(private readonly emploiDuTempsService: EmploiDuTempsService) {}

  @Post()
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: "Ajouter un créneau (avec détection des conflits)" })
  create(
    @Body() createEmploiDuTempDto: CreateEmploiDuTempDto,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.emploiDuTempsService.create(
      createEmploiDuTempDto,
      etablissementId,
    );
  }

  @Get()
  @ApiOperation({ summary: 'Lister les créneaux de la semaine' })
  findAll(
    @CurrentUser('etablissementId') etablissementId: string,
    @Query('classeId') classeId?: string,
    @Query('professeurId') professeurId?: string,
    @Query('jour') jour?: JourSemaine,
  ) {
    return this.emploiDuTempsService.findAll(etablissementId, {
      classeId,
      professeurId,
      jour,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter un créneau' })
  findOne(
    @Param('id') id: string,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.emploiDuTempsService.findOne(id, etablissementId);
  }

  @Patch(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Modifier un créneau' })
  update(
    @Param('id') id: string,
    @Body() updateEmploiDuTempDto: UpdateEmploiDuTempDto,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.emploiDuTempsService.update(
      id,
      updateEmploiDuTempDto,
      etablissementId,
    );
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Supprimer un créneau' })
  remove(
    @Param('id') id: string,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.emploiDuTempsService.remove(id, etablissementId);
  }
}
