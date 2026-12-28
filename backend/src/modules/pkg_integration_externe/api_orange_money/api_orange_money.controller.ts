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
import { ApiOrangeMoneyService } from './api_orange_money.service';
import { CreateApiOrangeMoneyDto } from './dto/create-api_orange_money.dto';
import { UpdateApiOrangeMoneyDto } from './dto/update-api_orange_money.dto';
import { ApiSecurise } from '../../../common/swagger/swagger-decorators';

const REPONSE_TEXTE = (valeur: string) => ({
  description: 'Réponse textuelle du service',
  content: { 'application/json': { example: valeur, type: 'string' } },
});

@ApiTags('Orange Money')
@ApiSecurise()
@Controller('api-orange-money')
export class ApiOrangeMoneyController {
  constructor(private readonly apiOrangeMoneyService: ApiOrangeMoneyService) {}

  @Post()
  @ApiOperation({ summary: 'Créer une ressource apiOrangeMoney' })
  @ApiCreatedResponse(REPONSE_TEXTE('This action adds a new apiOrangeMoney'))
  create(@Body() createDto: CreateApiOrangeMoneyDto) {
    return this.apiOrangeMoneyService.create(createDto);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les ressources apiOrangeMoney' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns all apiOrangeMoney'))
  findAll() {
    return this.apiOrangeMoneyService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une ressource apiOrangeMoney (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns a #1 apiOrangeMoney'))
  findOne(@Param('id') id: string) {
    return this.apiOrangeMoneyService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une ressource apiOrangeMoney (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action updates a #1 apiOrangeMoney'))
  update(@Param('id') id: string, @Body() updateDto: UpdateApiOrangeMoneyDto) {
    return this.apiOrangeMoneyService.update(+id, updateDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une ressource apiOrangeMoney (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action removes a #1 apiOrangeMoney'))
  remove(@Param('id') id: string) {
    return this.apiOrangeMoneyService.remove(+id);
  }
}
