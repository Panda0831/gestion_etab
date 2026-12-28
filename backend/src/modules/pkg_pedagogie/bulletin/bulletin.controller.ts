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
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { streamBulletinPdf } from './bulletin-pdf';
import { BulletinService } from './bulletin.service';
import { GenererBulletinsDto } from './dto/generer-bulletins.dto';
import { UpdateBulletinDto } from './dto/update-bulletin.dto';
import {
  BulletinReponseDto,
  GenerationBulletinsReponseDto,
} from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Bulletins')
@Controller('bulletin')
@ApiSecurise()
export class BulletinController {
  constructor(private readonly bulletinService: BulletinService) {}

  @Post('generer')
  @ApiOperation({
    summary: 'Calculer les moyennes et générer les bulletins d’une classe',
    description:
      'Calcule les moyennes pondérées par matière, la moyenne générale, le rang (ex æquo partagent le rang) et la mention selon le seuil de rattrapage.',
  })
  @ApiCreeObjet(GenerationBulletinsReponseDto, 'Bulletins générés ou mis à jour')
  @ApiErreursCrud()
  generate(
    @Body() dto: GenererBulletinsDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.bulletinService.generate(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les bulletins accessibles' })
  @ApiListeDe(BulletinReponseDto)
  findAll(@CurrentUser() user: JwtPayload) {
    return this.bulletinService.findAll(user);
  }

  @Get(':id/pdf')
  @ApiOperation({ summary: 'Télécharger le bulletin au format PDF' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'Fichier PDF du bulletin',
    content: {
      'application/pdf': {
        schema: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiErreursCrud({ notFound: 'Bulletin introuvable' })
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
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(BulletinReponseDto)
  @ApiErreursCrud({ notFound: 'Bulletin introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.bulletinService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier un bulletin (mention, rang, moyenne…)' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(BulletinReponseDto)
  @ApiErreursCrud({ notFound: 'Bulletin introuvable' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateBulletinDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.bulletinService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer un bulletin' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(BulletinReponseDto)
  @ApiErreursCrud({ notFound: 'Bulletin introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.bulletinService.remove(id, user);
  }
}
