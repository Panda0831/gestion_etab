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
import { BulletinDetailService } from './bulletin-detail.service';
import { CreateBulletinDetailDto } from './dto/create-bulletin-detail.dto';
import { UpdateBulletinDetailDto } from './dto/update-bulletin-detail.dto';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_DETAIL = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  bulletinId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  noteId: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d',
  moyenneMatiere: '14.50',
  coefficient: '2.00',
};

@ApiTags('Détails bulletin')
@Controller('bulletin-detail')
export class BulletinDetailController {
  constructor(private readonly bulletinDetailService: BulletinDetailService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Créer une ligne de détail de bulletin' })
  @ApiCreeGenerique('Détail créé', EXEMPLE_DETAIL)
  @ApiErreursCrud({ conflict: 'Cette note figure déjà dans ce bulletin' })
  create(@Body() createBulletinDetailDto: CreateBulletinDetailDto) {
    return this.bulletinDetailService.create(createBulletinDetailDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les lignes de bulletins' })
  @ApiOkResponse(ApiObjetGenerique('Liste des lignes', [EXEMPLE_DETAIL]))
  findAll() {
    return this.bulletinDetailService.findAll();
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter une ligne de bulletin' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Ligne trouvée', EXEMPLE_DETAIL))
  @ApiErreursCrud({ notFound: 'Ligne de bulletin introuvable' })
  findOne(@Param('id') id: string) {
    return this.bulletinDetailService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier une ligne de bulletin' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Ligne mise à jour', EXEMPLE_DETAIL))
  @ApiErreursCrud({ notFound: 'Ligne de bulletin introuvable' })
  update(
    @Param('id') id: string,
    @Body() updateBulletinDetailDto: UpdateBulletinDetailDto,
  ) {
    return this.bulletinDetailService.update(id, updateBulletinDetailDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer une ligne de bulletin' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Ligne supprimée' })
  @ApiErreursCrud({ notFound: 'Ligne de bulletin introuvable' })
  remove(@Param('id') id: string) {
    return this.bulletinDetailService.remove(id);
  }
}
