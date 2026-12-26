import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { ClubEvenementOrganisateurService } from './club-evenement-organisateur.service';
import { CreateClubEvenementOrganisateurDto } from './dto/create-club-evenement-organisateur.dto';
import { UpdateClubEvenementOrganisateurDto } from './dto/update-club-evenement-organisateur.dto';

@ApiTags('Organisateurs d’événements')
@Controller('club-evenement-organisateur')
export class ClubEvenementOrganisateurController {
  constructor(
    private readonly clubEvenementOrganisateurService: ClubEvenementOrganisateurService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Ajouter un organisateur à un club ou événement' })
  create(
    @Body() dto: CreateClubEvenementOrganisateurDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementOrganisateurService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les organisateurs de l’établissement' })
  findAll(@CurrentUser() user: JwtPayload) {
    return this.clubEvenementOrganisateurService.findAll(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une participation d’organisateur' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.clubEvenementOrganisateurService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier le rôle d’un organisateur' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateClubEvenementOrganisateurDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementOrganisateurService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Retirer un organisateur' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.clubEvenementOrganisateurService.remove(id, user);
  }
}
