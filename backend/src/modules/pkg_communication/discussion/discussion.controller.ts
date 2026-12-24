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
import { RoleUtilisateur, TypeDiscussion } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { DiscussionService } from './discussion.service';
import { CreateDiscussionDto } from './dto/create-discussion.dto';
import { UpdateDiscussionDto } from './dto/update-discussion.dto';

@ApiTags('Discussions')
@Controller('discussion')
export class DiscussionController {
  constructor(private readonly discussionService: DiscussionService) {}

  @Post()
  @Roles(
    RoleUtilisateur.DIRECTEUR,
    RoleUtilisateur.SECRETAIRE,
    RoleUtilisateur.PROFESSEUR,
  )
  @ApiOperation({ summary: 'Créer une discussion groupée par type' })
  create(
    @Body() dto: CreateDiscussionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.discussionService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les discussions accessibles' })
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('type') type?: TypeDiscussion,
  ) {
    return this.discussionService.findAll(user, { type });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une discussion et ses messages' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.discussionService.findOne(id, user);
  }

  @Patch(':id')
  @Roles(
    RoleUtilisateur.DIRECTEUR,
    RoleUtilisateur.SECRETAIRE,
    RoleUtilisateur.PROFESSEUR,
  )
  @ApiOperation({ summary: 'Renommer une discussion' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateDiscussionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.discussionService.update(id, dto, user);
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiOperation({ summary: 'Supprimer une discussion' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.discussionService.remove(id, user);
  }
}
