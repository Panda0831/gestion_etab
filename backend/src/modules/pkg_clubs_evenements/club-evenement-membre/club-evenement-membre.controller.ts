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
import { ClubEvenementMembreService } from './club-evenement-membre.service';
import { CreateClubEvenementMembreDto } from './dto/create-club-evenement-membre.dto';
import { UpdateClubEvenementMembreDto } from './dto/update-club-evenement-membre.dto';

@ApiTags('Membres de clubs')
@Controller('club-evenement-membre')
export class ClubEvenementMembreController {
  constructor(
    private readonly clubEvenementMembreService: ClubEvenementMembreService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Ajouter un membre à un club (MEMBRE / BUREAU)' })
  create(
    @Body() dto: CreateClubEvenementMembreDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementMembreService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les membres de l’établissement' })
  findAll(@CurrentUser() user: JwtPayload) {
    return this.clubEvenementMembreService.findAll(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une adhésion' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.clubEvenementMembreService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Changer le rôle d’un membre' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateClubEvenementMembreDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.clubEvenementMembreService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Retirer un membre ou quitter un club' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.clubEvenementMembreService.remove(id, user);
  }
}
