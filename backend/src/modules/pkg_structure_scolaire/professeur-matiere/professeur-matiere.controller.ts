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
import { RoleUtilisateur } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { CreateProfesseurMatiereDto } from './dto/create-professeur-matiere.dto';
import { UpdateProfesseurMatiereDto } from './dto/update-professeur-matiere.dto';
import { ProfesseurMatiereService } from './professeur-matiere.service';

@ApiTags('Affectations professeur / matière')
@Controller('professeur-matiere')
export class ProfesseurMatiereController {
  constructor(
    private readonly professeurMatiereService: ProfesseurMatiereService,
  ) {}

  @Post()
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Affecter un professeur à une matière' })
  create(
    @Body() createProfesseurMatiereDto: CreateProfesseurMatiereDto,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.professeurMatiereService.create(
      createProfesseurMatiereDto,
      etablissementId,
    );
  }

  @Get()
  @ApiOperation({ summary: 'Lister les affectations de l’établissement' })
  findAll(
    @CurrentUser('etablissementId') etablissementId: string,
    @Query('professeurId') professeurId?: string,
    @Query('matiereId') matiereId?: string,
  ) {
    return this.professeurMatiereService.findAll(etablissementId, {
      professeurId,
      matiereId,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une affectation' })
  findOne(
    @Param('id') id: string,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.professeurMatiereService.findOne(id, etablissementId);
  }

  @Patch(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Modifier une affectation' })
  update(
    @Param('id') id: string,
    @Body() updateProfesseurMatiereDto: UpdateProfesseurMatiereDto,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.professeurMatiereService.update(
      id,
      updateProfesseurMatiereDto,
      etablissementId,
    );
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Retirer une affectation' })
  remove(
    @Param('id') id: string,
    @CurrentUser('etablissementId') etablissementId: string,
  ) {
    return this.professeurMatiereService.remove(id, etablissementId);
  }
}
