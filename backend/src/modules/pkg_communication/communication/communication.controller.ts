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
import { RoleUtilisateur, TypeCommunication } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { CommunicationService } from './communication.service';
import { CreateCommunicationDto } from './dto/create-communication.dto';
import { UpdateCommunicationDto } from './dto/update-communication.dto';

@ApiTags('Communications')
@Controller('communication')
export class CommunicationController {
  constructor(private readonly communicationService: CommunicationService) {}

  @Post()
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Publier une annonce ou envoyer une notification' })
  create(
    @Body() dto: CreateCommunicationDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.communicationService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les annonces et notifications visibles' })
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('type') type?: TypeCommunication,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.communicationService.findAll(user, {
      type,
      unreadOnly: unreadOnly === 'true',
    });
  }

  @Get('notifications')
  @ApiOperation({ summary: 'Lister les notifications privées reçues' })
  findNotifications(@CurrentUser() user: JwtPayload) {
    return this.communicationService.findNotifications(user);
  }

  @Get('destinataires')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({
    summary: 'Lister les utilisateurs de l’établissement pour cibler une notification',
  })
  findDestinataires(@CurrentUser() user: JwtPayload) {
    return this.communicationService.findDestinataires(user);
  }

  @Patch(':id/lu')
  @ApiOperation({ summary: 'Marquer une notification comme lue' })
  markAsRead(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.communicationService.markAsRead(id, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une communication' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.communicationService.findOne(id, user);
  }

  @Patch(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Modifier une annonce' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCommunicationDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.communicationService.update(id, dto, user);
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Supprimer une annonce' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.communicationService.remove(id, user);
  }
}
