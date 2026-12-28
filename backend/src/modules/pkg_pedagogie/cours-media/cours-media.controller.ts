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
import { CoursMediaService } from './cours-media.service';
import { CreateCoursMediaDto } from './dto/create-cours-media.dto';
import { UpdateCoursMediaDto } from './dto/update-cours-media.dto';
import { CoursMediaReponseDto } from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Cours médias')
@Controller('cours-media')
export class CoursMediaController {
  constructor(private readonly coursMediaService: CoursMediaService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Enregistrer une métadonnée de média de cours' })
  @ApiCreeObjet(CoursMediaReponseDto, 'Média créé')
  @ApiErreursCrud()
  create(@Body() createCoursMediaDto: CreateCoursMediaDto) {
    return this.coursMediaService.create(createCoursMediaDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister tous les médias de cours' })
  @ApiListeDe(CoursMediaReponseDto)
  findAll() {
    return this.coursMediaService.findAll();
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter un média de cours' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(CoursMediaReponseDto)
  @ApiErreursCrud({ notFound: 'Média introuvable' })
  findOne(@Param('id') id: string) {
    return this.coursMediaService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier un média de cours' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(CoursMediaReponseDto)
  @ApiErreursCrud({ notFound: 'Média introuvable' })
  update(
    @Param('id') id: string,
    @Body() updateCoursMediaDto: UpdateCoursMediaDto,
  ) {
    return this.coursMediaService.update(id, updateCoursMediaDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer un média de cours' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Média supprimé', type: CoursMediaReponseDto })
  @ApiErreursCrud({ notFound: 'Média introuvable' })
  remove(@Param('id') id: string) {
    return this.coursMediaService.remove(id);
  }
}
