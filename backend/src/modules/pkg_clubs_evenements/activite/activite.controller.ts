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
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { ActiviteService } from './activite.service';
import { CreateActiviteDto } from './dto/create-activite.dto';
import { UpdateActiviteDto } from './dto/update-activite.dto';

@ApiTags('Agenda des activités')
@Controller('activite')
export class ActiviteController {
  constructor(private readonly activiteService: ActiviteService) {}

  @Post()
  @ApiOperation({ summary: 'Programmer une activité (titre, date, lieu)' })
  create(@Body() dto: CreateActiviteDto, @CurrentUser() user: JwtPayload) {
    return this.activiteService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Agenda chronologique des activités' })
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('clubEvenementId') clubEvenementId?: string,
  ) {
    return this.activiteService.findAll(user, clubEvenementId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une activité' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.activiteService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une activité' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateActiviteDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.activiteService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une activité' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.activiteService.remove(id, user);
  }
}
