import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CoursService } from './cours.service';
import { CreateCourDto } from './dto/create-cour.dto';
import { UpdateCourDto } from './dto/update-cour.dto';
import {
  CoursMediaReponseDto,
  CoursReponseDto,
} from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Cours')
@Controller('cours')
export class CoursController {
  constructor(private readonly coursService: CoursService) {}

  @Post()
  @ApiSecurise()
  @ApiOperation({ summary: 'Créer un cours (enseignant connecté)' })
  @ApiCreeObjet(CoursReponseDto, 'Cours créé')
  @ApiErreursCrud()
  create(@Req() req: any, @Body() createCourDto: CreateCourDto) {
    return this.coursService.create(req.user.sub, createCourDto);
  }

  @Post(':id/medias')
  @UseInterceptors(
    FilesInterceptor('files', 5, { limits: { fileSize: 100 * 1024 * 1024 } }),
  )
  @ApiSecurise()
  @ApiOperation({
    summary: 'Téléverser jusqu’à 5 supports (PDF, vidéo, image, audio ; 100 Mo max par fichier)',
  })
  @ApiConsumes('multipart/form-data')
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
          description: 'Fichiers à envoyer (champ multipart « files »)',
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Médias téléversés dans MinIO et enregistrés',
    type: [CoursMediaReponseDto],
  })
  @ApiErreursCrud({ notFound: 'Cours introuvable ou non autorisé' })
  addMedias(
    @Req() req: any,
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.coursService.addMedias(id, req.user.sub, files);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les cours avec leurs supports' })
  @ApiListeDe(CoursReponseDto, 'Liste des cours')
  findAll() {
    return this.coursService.findAll();
  }

  @Get('professeur/:professeurId')
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les cours d’un enseignant' })
  @ApiParam({
    name: 'professeurId',
    description: 'Identifiant utilisateur de l’enseignant',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiListeDe(CoursReponseDto)
  findByProfesseur(@Param('professeurId') professeurId: string) {
    return this.coursService.findByProfesseur(professeurId);
  }

  @Get('classe/:classeId')
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les cours d’une classe' })
  @ApiParam({
    name: 'classeId',
    description: 'Identifiant de la classe',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiListeDe(CoursReponseDto)
  findByClasseId(@Param('classeId') classeId: string) {
    return this.coursService.findCoursByClasseId(classeId);
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter un cours et ses médias' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(CoursReponseDto, 'Cours trouvé')
  @ApiErreursCrud({ notFound: 'Cours introuvable' })
  findOne(@Param('id') id: string) {
    return this.coursService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier un cours (propriétaire uniquement)' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(CoursReponseDto, 'Cours mis à jour')
  @ApiErreursCrud({ notFound: 'Cours introuvable ou non autorisé' })
  update(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updateCourDto: UpdateCourDto,
  ) {
    return this.coursService.update(id, req.user.sub, updateCourDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer un cours (propriétaire uniquement)' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Cours et médias supprimés' })
  @ApiErreursCrud({ notFound: 'Cours introuvable ou non autorisé' })
  remove(@Req() req: any, @Param('id') id: string) {
    return this.coursService.remove(id, req.user.sub);
  }

  @Delete(':id/medias/:mediaId')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer un support d’un cours (MinIO + base)' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiParam({
    name: 'mediaId',
    description: 'Identifiant du média',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiOkResponse({
    description: 'Média supprimé',
    schema: { example: { deleted: true } },
  })
  @ApiErreursCrud({ notFound: 'Média ou cours introuvable' })
  removeMedia(
    @Req() req: any,
    @Param('id') id: string,
    @Param('mediaId') mediaId: string,
  ) {
    return this.coursService.removeMedia(id, mediaId, req.user.sub);
  }
}
