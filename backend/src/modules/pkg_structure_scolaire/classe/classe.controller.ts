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
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ClasseService } from './classe.service';
import { CreateClasseDto } from './dto/create-classe.dto';
import { UpdateClasseDto } from './dto/update-classe.dto';
import { Public } from '../../pkg_auth/decorators/public.decorator';
import { ClasseResumeDto } from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Classes')
@Controller('classe')
export class ClasseController {
  constructor(private readonly classeService: ClasseService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Créer une classe (authentifié)' })
  @ApiCreeObjet(ClasseResumeDto, 'Classe créée')
  @ApiErreursCrud({ conflict: 'Cette classe existe déjà pour cette année scolaire' })
  create(@Body() createClasseDto: CreateClasseDto) {
    return this.classeService.create(createClasseDto);
  }

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Lister les classes (public, pour le formulaire d’inscription)',
  })
  @ApiQuery({
    name: 'etablissementId',
    required: false,
    format: 'uuid',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiQuery({ name: 'anneeScolaire', required: false, example: '2026-2027' })
  @ApiListeDe(ClasseResumeDto, 'Classes correspondant aux filtres')
  findAll(
    @Query('etablissementId') etablissementId?: string,
    @Query('anneeScolaire') anneeScolaire?: string,
  ) {
    return this.classeService.findAll(etablissementId, anneeScolaire);
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter une classe par son identifiant' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Classe trouvée', type: ClasseResumeDto })
  @ApiErreursCrud({ notFound: 'Classe introuvable' })
  findOne(@Param('id') id: string) {
    return this.classeService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier une classe' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Classe mise à jour', type: ClasseResumeDto })
  @ApiErreursCrud({ notFound: 'Classe introuvable' })
  update(@Param('id') id: string, @Body() updateClasseDto: UpdateClasseDto) {
    return this.classeService.update(id, updateClasseDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer une classe' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Classe supprimée' })
  @ApiErreursCrud({ notFound: 'Classe introuvable' })
  remove(@Param('id') id: string) {
    return this.classeService.remove(id);
  }
}
