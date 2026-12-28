import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { MatiereService } from './matiere.service';
import { CreateMatiereDto } from './dto/create-matiere.dto';
import { UpdateMatiereDto } from './dto/update-matiere.dto';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_MATIERE = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  etablissementId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  nom: 'Mathématiques',
  code: 'MATH',
  coefficient: 4,
};

@ApiTags('Matières')
@Controller('matiere')
export class MatiereController {
  constructor(private readonly matiereService: MatiereService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Créer une matière' })
  @ApiCreeGenerique('Matière créée', EXEMPLE_MATIERE)
  @ApiErreursCrud({ conflict: 'Une matière porte déjà ce nom dans cet établissement' })
  create(@Body() createMatiereDto: CreateMatiereDto) {
    return this.matiereService.create(createMatiereDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les matières' })
  @ApiQuery({
    name: 'etablissementId',
    required: false,
    format: 'uuid',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiOkResponse(
    ApiObjetGenerique('Liste des matières', [EXEMPLE_MATIERE]),
  )
  findAll(@Query('etablissementId') etablissementId?: string) {
    return this.matiereService.findAll(etablissementId);
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter une matière' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Matière trouvée', EXEMPLE_MATIERE))
  @ApiErreursCrud({ notFound: 'Matière introuvable' })
  findOne(@Param('id') id: string) {
    return this.matiereService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier une matière' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Matière mise à jour', EXEMPLE_MATIERE))
  @ApiErreursCrud({ notFound: 'Matière introuvable' })
  update(@Param('id') id: string, @Body() updateMatiereDto: UpdateMatiereDto) {
    return this.matiereService.update(id, updateMatiereDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer une matière' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Matière supprimée' })
  @ApiErreursCrud({ notFound: 'Matière introuvable' })
  remove(@Param('id') id: string) {
    return this.matiereService.remove(id);
  }
}
