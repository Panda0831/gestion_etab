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
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { ClubEvenementService } from './club-evenement.service';
import { CreateClubEvenementDto } from './dto/create-club-evenement.dto';
import { CreateEvenementDto } from './dto/create-evenement.dto';
import { UpdateClubEvenementDto } from './dto/update-club-evenement.dto';
import { UpdateStatutClubDto } from './dto/update-statut-club.dto';

@ApiTags('Clubs & Événements')
@Controller('club-evenement')
export class ClubEvenementController {
  constructor(private readonly clubEvenementService: ClubEvenementService) {}

  @Post()
  @ApiOperation({ summary: 'Créer un club avec responsable et membres' })
  create(@Body() dto: CreateClubEvenementDto, @CurrentUser() user: JwtPayload) {
    return this.clubEvenementService.create(dto, user);
  }

  @Post('evenement')
  @Roles(
    RoleUtilisateur.DIRECTEUR,
    RoleUtilisateur.SECRETAIRE,
    RoleUtilisateur.PROFESSEUR,
  )
  @ApiOperation({
    summary: 'Créer un événement avec dates, lieu, budget et organisateurs',
  })
  createEvenement(
    @Body() dto: CreateEvenementDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementService.createEvenement(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les clubs et événements de l’établissement' })
  findAll(@CurrentUser() user: JwtPayload, @Query('type') type?: 'CLUB' | 'EVENEMENT') {
    return this.clubEvenementService.findAll(user, type);
  }

  // Doit rester avant @Get(':id')
  @Get('demandes')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Lister les demandes de clubs en attente' })
  findDemandes(@CurrentUser() user: JwtPayload) {
    return this.clubEvenementService.findDemandes(user.etablissementId);
  }

  // Doit rester avant @Get(':id')
  @Get('utilisateur/:utilisateurId')
  @ApiOperation({ summary: 'Lister les clubs d’un utilisateur' })
  findByUtilisateur(
    @Param('utilisateurId') utilisateurId: string,
    @Query('type') type: 'CLUB' | 'EVENEMENT',
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementService.findByUtilisateur(utilisateurId, type, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter un club ou un événement' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.clubEvenementService.findOne(id, user.etablissementId);
  }

  @Patch(':id/statut')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Valider ou annuler un club ou un événement' })
  changerStatut(
    @Param('id') id: string,
    @Body() dto: UpdateStatutClubDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementService.changerStatut(
      id,
      user.etablissementId,
      dto.statut,
    );
  }

  @Patch(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Modifier un club ou un événement' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateClubEvenementDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementService.update(id, user.etablissementId, dto);
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Supprimer un club ou un événement' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.clubEvenementService.remove(id, user.etablissementId);
  }
}
