import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { streamBulletinPdf } from './bulletin-pdf';
import { BulletinService } from './bulletin.service';
import { GenererBulletinsDto } from './dto/generer-bulletins.dto';
import { UpdateBulletinDto } from './dto/update-bulletin.dto';

@ApiTags('Bulletins')
@Controller('bulletin')
export class BulletinController {
  constructor(private readonly bulletinService: BulletinService) {}

  @Post('generer')
  @ApiOperation({
    summary: 'Calculer les moyennes et générer les bulletins d’une classe',
  })
  generate(
    @Body() dto: GenererBulletinsDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.bulletinService.generate(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les bulletins accessibles' })
  findAll(@CurrentUser() user: JwtPayload) {
    return this.bulletinService.findAll(user);
  }

  @Get(':id/pdf')
  @ApiOperation({ summary: 'Télécharger le bulletin au format PDF' })
  async pdf(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
  ) {
    const { bulletin, etablissementNom } =
      await this.bulletinService.getPdfData(id, user);
    streamBulletinPdf(res, bulletin, etablissementNom);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter un bulletin et le détail de ses notes' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.bulletinService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier un bulletin' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateBulletinDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.bulletinService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer un bulletin' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.bulletinService.remove(id, user);
  }
}
