import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { FournitureService } from './fourniture.service';
import { CreateFournitureDto } from './dto/create-fourniture.dto';
import { UpdateFournitureDto } from './dto/update-fourniture.dto';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_FOURNITURE = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  niveauId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  nom: 'Cahiers grands carreaux 200 pages',
  quantite: 5,
  description: 'Couverture obligatoire',
};

@ApiTags('Fournitures')
@Controller('fourniture')
export class FournitureController {
  constructor(private readonly fournitureService: FournitureService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Ajouter une fourniture à la liste d’un niveau' })
  @ApiCreeGenerique('Fourniture créée', EXEMPLE_FOURNITURE)
  @ApiErreursCrud()
  create(@Body() createFournitureDto: CreateFournitureDto) {
    return this.fournitureService.create(createFournitureDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les fournitures avec leur niveau' })
  @ApiOkResponse(
    ApiObjetGenerique('Liste des fournitures', [EXEMPLE_FOURNITURE]),
  )
  findAll() {
    return this.fournitureService.findAll();
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter une fourniture' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Fourniture trouvée', EXEMPLE_FOURNITURE))
  @ApiErreursCrud({ notFound: 'Fourniture introuvable' })
  findOne(@Param('id') id: string) {
    return this.fournitureService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier une fourniture' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Fourniture mise à jour', EXEMPLE_FOURNITURE))
  @ApiErreursCrud({ notFound: 'Fourniture introuvable' })
  update(
    @Param('id') id: string,
    @Body() updateFournitureDto: UpdateFournitureDto,
  ) {
    return this.fournitureService.update(id, updateFournitureDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer une fourniture' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Fourniture supprimée' })
  @ApiErreursCrud({ notFound: 'Fourniture introuvable' })
  remove(@Param('id') id: string) {
    return this.fournitureService.remove(id);
  }
}
