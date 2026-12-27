import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { EleveService } from './eleve.service';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleUtilisateur } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Public } from '../../pkg_auth/decorators/public.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { ValiderInscriptionDto } from './dto/valider-inscription.dto';

@ApiTags('Élèves')
@Controller('eleve')
export class EleveController {
  constructor(private readonly eleveService: EleveService) {}

  @Public()
  @Post()
  create(@Body() createEleveDto: CreateEleveDto) {
    return this.eleveService.create(createEleveDto);
  }

  @Get()
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('classeId') classeId?: string,
    @Query('statutInscription') statutInscription?: string,
  ) {
    return this.eleveService.findAll(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 6,
      search,
      classeId,
      statutInscription,
    );
  }

  @Get('admissions')
  findAdmissions(@Query('etablissementId') etablissementId?: string) {
    return this.eleveService.findAdmissions(etablissementId);
  }

  @Get('mes-enfants')
  @Roles(RoleUtilisateur.PARENT)
  @ApiOperation({ summary: 'Lister les enfants du parent connecté' })
  findEnfants(@CurrentUser() user: JwtPayload) {
    return this.eleveService.findEnfants(user);
  }

  @Post(':id/valider')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Valider une admission et affecter une classe' })
  validerInscription(
    @Param('id') id: string,
    @Body() dto: ValiderInscriptionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eleveService.validerInscription(id, dto.classeId, user);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.eleveService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateEleveDto: UpdateEleveDto) {
    return this.eleveService.update(id, updateEleveDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.eleveService.remove(id);
  }

  @Get("user/:userId")
  findByUserId(@Param("userId") userId: string) {
    return this.eleveService.findByUserId(userId);
  }
}
