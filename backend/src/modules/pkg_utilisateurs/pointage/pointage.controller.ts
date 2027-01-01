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
import { StatutPointage } from '@prisma/client';
import { PointageService } from './pointage.service';
import { CreatePointageDto } from './dto/create-pointage.dto';
import { UpdatePointageDto } from './dto/update-pointage.dto';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_POINTAGE = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  professeurId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  datePointage: '2026-12-28T00:00:00.000Z',
  heureArrivee: '2026-12-28T07:30:00.000Z',
  heureDepart: '2026-12-28T16:30:00.000Z',
  statut: StatutPointage.PRESENT,
};

@ApiTags('Pointage')
@Controller('pointage')
export class PointageController {
  constructor(private readonly pointageService: PointageService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Enregistrer un pointage de présence' })
  @ApiCreeGenerique('Pointage enregistré', EXEMPLE_POINTAGE)
  @ApiErreursCrud({
    conflict: 'Un pointage existe déjà pour cet enseignant à cette date',
  })
  create(
    @Body() createPointageDto: CreatePointageDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.pointageService.create(createPointageDto, user);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les pointages' })
  @ApiOkResponse(ApiObjetGenerique('Liste des pointages', [EXEMPLE_POINTAGE]))
  findAll(@CurrentUser() user: JwtPayload) {
    return this.pointageService.findAll(user);
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter un pointage' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Pointage trouvé', EXEMPLE_POINTAGE))
  @ApiErreursCrud({ notFound: 'Pointage introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.pointageService.findOne(id, user);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier un pointage' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Pointage mis à jour', EXEMPLE_POINTAGE))
  @ApiErreursCrud({ notFound: 'Pointage introuvable' })
  update(
    @Param('id') id: string,
    @Body() updatePointageDto: UpdatePointageDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.pointageService.update(id, updatePointageDto, user);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer un pointage' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Pointage supprimé' })
  @ApiErreursCrud({ notFound: 'Pointage introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.pointageService.remove(id, user);
  }
}
