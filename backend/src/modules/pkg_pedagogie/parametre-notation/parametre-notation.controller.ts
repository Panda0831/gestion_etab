import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ParametreNotationService } from './parametre-notation.service';
import { CreateParametreNotationDto } from './dto/create-parametre-notation.dto';
import { UpdateParametreNotationDto } from './dto/update-parametre-notation.dto';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_PARAMETRE = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  etablissementId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  typeEtablissement: 'LYCEE',
  mode: 'DEFAUT',
  regleCalcul: { seuilRattrapage: 10 },
  seuilRattrapage: '10',
};

@ApiTags('Paramètres de notation')
@Controller('parametre-notation')
export class ParametreNotationController {
  constructor(
    private readonly parametreNotationService: ParametreNotationService,
  ) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Créer les paramètres de notation d’un établissement' })
  @ApiCreeGenerique('Paramètres créés', EXEMPLE_PARAMETRE)
  @ApiErreursCrud({ conflict: 'Des paramètres existent déjà pour cet établissement' })
  create(@Body() createParametreNotationDto: CreateParametreNotationDto) {
    return this.parametreNotationService.create(createParametreNotationDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les paramètres de notation' })
  @ApiOkResponse(
    ApiObjetGenerique('Liste des paramètres', [EXEMPLE_PARAMETRE]),
  )
  findAll() {
    return this.parametreNotationService.findAll();
  }

  @Get('etablissement/:etablissementId')
  @ApiSecurise()
  @ApiOperation({ summary: 'Obtenir les paramètres d’un établissement' })
  @ApiParam({
    name: 'etablissementId',
    description: 'Identifiant de l’établissement',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiOkResponse(ApiObjetGenerique('Paramètres trouvés', EXEMPLE_PARAMETRE))
  findByEtablissement(@Param('etablissementId') etablissementId: string) {
    return this.parametreNotationService.findByEtablissement(etablissementId);
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter des paramètres par identifiant' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Paramètres trouvés', EXEMPLE_PARAMETRE))
  @ApiErreursCrud({ notFound: 'Paramètres introuvables' })
  findOne(@Param('id') id: string) {
    return this.parametreNotationService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier des paramètres de notation' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Paramètres mis à jour', EXEMPLE_PARAMETRE))
  @ApiErreursCrud({ notFound: 'Paramètres introuvables' })
  update(
    @Param('id') id: string,
    @Body() updateParametreNotationDto: UpdateParametreNotationDto,
  ) {
    return this.parametreNotationService.update(id, updateParametreNotationDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer des paramètres de notation' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Paramètres supprimés' })
  @ApiErreursCrud({ notFound: 'Paramètres introuvables' })
  remove(@Param('id') id: string) {
    return this.parametreNotationService.remove(id);
  }
}
