import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiMvolaService } from './api_mvola.service';
import { CreateApiMvolaDto } from './dto/create-api_mvola.dto';
import { UpdateApiMvolaDto } from './dto/update-api_mvola.dto';
import { ApiSecurise } from '../../../common/swagger/swagger-decorators';

const REPONSE_TEXTE = (valeur: string) => ({
  description: 'Réponse textuelle du service',
  content: { 'application/json': { example: valeur, type: 'string' } },
});

@ApiTags('MVola')
@ApiSecurise()
@Controller('api-mvola')
export class ApiMvolaController {
  constructor(private readonly apiMvolaService: ApiMvolaService) {}

  @Post()
  @ApiOperation({ summary: 'Créer une ressource apiMvola' })
  @ApiCreatedResponse(REPONSE_TEXTE('This action adds a new apiMvola'))
  create(@Body() createDto: CreateApiMvolaDto) {
    return this.apiMvolaService.create(createDto);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les ressources apiMvola' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns all apiMvola'))
  findAll() {
    return this.apiMvolaService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une ressource apiMvola (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns a #1 apiMvola'))
  findOne(@Param('id') id: string) {
    return this.apiMvolaService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une ressource apiMvola (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action updates a #1 apiMvola'))
  update(@Param('id') id: string, @Body() updateDto: UpdateApiMvolaDto) {
    return this.apiMvolaService.update(+id, updateDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une ressource apiMvola (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action removes a #1 apiMvola'))
  remove(@Param('id') id: string) {
    return this.apiMvolaService.remove(+id);
  }
}
