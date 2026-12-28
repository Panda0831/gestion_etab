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
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { EleveService } from './eleve.service';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';
import { RoleUtilisateur, StatutInscription } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Public } from '../../pkg_auth/decorators/public.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { ValiderInscriptionDto } from './dto/valider-inscription.dto';
import {
  ElevePaginationDto,
  EleveReponseDto,
} from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Élèves')
@Controller('eleve')
export class EleveController {
  constructor(private readonly eleveService: EleveService) {}

  @Public()
  @Post()
  @ApiOperation({
    summary: 'Créer un dossier élève (inscription publique)',
    description:
      'Crée le compte utilisateur associé et le profil élève avec le statut `EN_ATTENTE` en attendant la validation de l’administration.',
  })
  @ApiCreeObjet(EleveReponseDto, 'Élève créé (statut EN_ATTENTE)')
  @ApiErreursCrud({ conflict: 'Un compte existe déjà avec cet email' })
  create(@Body() createEleveDto: CreateEleveDto) {
    return this.eleveService.create(createEleveDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({
    summary: 'Lister les élèves (paginé et filtrable)',
    description: 'Renvoie `{ data, total, page, limit, totalPages }`. `limit` vaut 6 par défaut.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 6 })
  @ApiQuery({ name: 'search', required: false, example: 'Rakoto' })
  @ApiQuery({
    name: 'classeId',
    required: false,
    format: 'uuid',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiQuery({
    name: 'statutInscription',
    required: false,
    enum: StatutInscription,
    example: StatutInscription.INSCRIT,
  })
  @ApiReponseObjet(ElevePaginationDto, 'Page de résultats')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('classeId') classeId?: string,
    @Query('statutInscription') statutInscription?: string,
  ) {
    return this.eleveService.findAll(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 6,
      search,
      classeId,
      statutInscription,
    );
  }

  @Get('admissions')
  @ApiSecurise()
  @ApiOperation({
    summary: 'Lister les demandes d’admission en attente (statut EN_ATTENTE)',
  })
  @ApiQuery({
    name: 'etablissementId',
    required: false,
    format: 'uuid',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiListeDe(EleveReponseDto)
  findAdmissions(@Query('etablissementId') etablissementId?: string) {
    return this.eleveService.findAdmissions(etablissementId);
  }

  @Get('mes-enfants')
  @Roles(RoleUtilisateur.PARENT)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Lister les enfants du parent connecté',
    description: 'Réservé au rôle `PARENT`.',
  })
  @ApiListeDe(EleveReponseDto)
  findEnfants(@CurrentUser() user: JwtPayload) {
    return this.eleveService.findEnfants(user);
  }

  @Post(':id/valider')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Valider une admission et affecter une classe',
    description: 'Réservé aux rôles `DIRECTEUR` et `SECRETAIRE`. Passe le statut à `INSCRIT`.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiCreatedResponse({
    description: 'Inscription validée et élève affecté',
    type: EleveReponseDto,
  })
  @ApiErreursCrud({ notFound: 'Élève introuvable' })
  validerInscription(
    @Param('id') id: string,
    @Body() dto: ValiderInscriptionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eleveService.validerInscription(id, dto.classeId, user);
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter un dossier élève' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(EleveReponseDto)
  @ApiErreursCrud({ notFound: 'Élève introuvable' })
  findOne(@Param('id') id: string) {
    return this.eleveService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier un dossier élève' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(EleveReponseDto)
  @ApiErreursCrud({ notFound: 'Élève introuvable' })
  update(@Param('id') id: string, @Body() updateEleveDto: UpdateEleveDto) {
    return this.eleveService.update(id, updateEleveDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer un dossier élève' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Élève supprimé' })
  @ApiErreursCrud({ notFound: 'Élève introuvable' })
  remove(@Param('id') id: string) {
    return this.eleveService.remove(id);
  }

  @Get('user/:userId')
  @ApiSecurise()
  @ApiOperation({ summary: 'Trouver un élève à partir de son identifiant utilisateur' })
  @ApiParam({
    name: 'userId',
    description: 'Identifiant du compte utilisateur',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiReponseObjet(EleveReponseDto)
  @ApiErreursCrud({ notFound: 'Élève introuvable pour cet utilisateur' })
  findByUserId(@Param('userId') userId: string) {
    return this.eleveService.findByUserId(userId);
  }
}
