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
import { RefuserInscriptionDto } from './dto/refuser-inscription.dto';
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
    summary:
      'Créer un dossier élève (inscription publique, matricule automatique)',
    description:
      'Crée le profil élève rattaché à un compte de rôle `ELEVE` avec le statut `EN_ATTENTE` (forcé). Le `matricule` est généré automatiquement côté serveur au format `MAT-<année>-<séquence>` via une séquence transactionnelle verrouillée (`pg_advisory_xact_lock`) : toute valeur `matricule` ou `statutInscription` envoyée par le client est ignorée. La classe et le parent, s’ils sont fournis, doivent appartenir à l’établissement du compte élève.',
  })
  @ApiCreeObjet(
    EleveReponseDto,
    'Élève créé (statut EN_ATTENTE, matricule attribué)',
  )
  @ApiErreursCrud({
    notFound: 'Utilisateur associé introuvable',
    conflict: 'Un dossier élève existe déjà pour cet utilisateur',
  })
  create(@Body() createEleveDto: CreateEleveDto) {
    return this.eleveService.create(createEleveDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({
    summary: 'Lister les élèves de son établissement (paginé et filtrable)',
    description:
      'Renvoie `{ data, total, page, limit, totalPages }` limité à l’établissement du jeton (`limit` vaut 6 par défaut, maximum 100). Les objets `utilisateur` ne contiennent jamais `motDePasse`.',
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
    @CurrentUser() user: JwtPayload,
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
      user.etablissementId,
    );
  }

  @Get('admissions')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Lister les demandes d’admission en attente (statut EN_ATTENTE)',
    description:
      'Réservé aux rôles `DIRECTEUR` et `SECRETAIRE`. La liste est toujours scopée à l’établissement du jeton JWT, même si un autre `etablissementId` est passé en paramètre.',
  })
  @ApiQuery({
    name: 'etablissementId',
    required: false,
    format: 'uuid',
    description: 'Ignoré au profit de l’établissement du jeton JWT',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiListeDe(EleveReponseDto)
  findAdmissions(
    @CurrentUser() user: JwtPayload,
    @Query('etablissementId') etablissementId?: string,
  ) {
    return this.eleveService.findAdmissions(user, etablissementId);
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
    summary:
      'Valider une admission, attribuer la classe et garantir le matricule',
    description:
      'Réservé aux rôles `DIRECTEUR` et `SECRETAIRE`. Passe le statut à `INSCRIT`, attribue la `classeId` (du même établissement), efface `motifRefus` et conserve le matricule auto existant (ou en génère un nouveau si absent ou égal à `3350`). Une seconde validation ou une validation concurrente renvoie `400`.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiCreatedResponse({
    description: 'Inscription validée, matricule et classe attribués',
    type: EleveReponseDto,
  })
  @ApiErreursCrud({
    notFound: 'Élève ou classe introuvable dans cet établissement',
  })
  validerInscription(
    @Param('id') id: string,
    @Body() dto: ValiderInscriptionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eleveService.validerInscription(id, dto.classeId, user);
  }

  @Post(':id/refuser')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Refuser une demande d’admission avec un motif obligatoire',
    description:
      'Réservé aux rôles `DIRECTEUR` et `SECRETAIRE`. Exige un `motif` non vide (espaces ignorés, 1000 caractères max), passe le statut à `NON_INSCRIT` et enregistre le motif trimé dans `motifRefus`. Seule une demande `EN_ATTENTE` de son propre établissement peut être refusée (`404` sinon, `400` si déjà traitée).',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiCreatedResponse({
    description: 'Demande refusée avec son motif enregistré',
    type: EleveReponseDto,
  })
  @ApiErreursCrud({
    notFound: 'Élève introuvable dans cet établissement',
  })
  refuserInscription(
    @Param('id') id: string,
    @Body() dto: RefuserInscriptionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eleveService.refuserInscription(id, dto.motif, user);
  }

  @Get('user/:userId')
  @ApiSecurise()
  @ApiOperation({
    summary: 'Trouver un élève à partir de son identifiant utilisateur',
    description:
      'Scopé à l’établissement du jeton JWT (`404` si l’élève appartient à un autre établissement).',
  })
  @ApiParam({
    name: 'userId',
    description: 'Identifiant du compte utilisateur',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiReponseObjet(EleveReponseDto)
  @ApiErreursCrud({ notFound: 'Élève introuvable pour cet utilisateur' })
  findByUserId(
    @Param('userId') userId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eleveService.findByUserId(userId, user.etablissementId);
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter un dossier élève de son établissement' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(EleveReponseDto)
  @ApiErreursCrud({ notFound: 'Élève introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.eleveService.findOne(id, user.etablissementId);
  }

  @Patch(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Modifier les informations d’un dossier élève (administration)',
    description:
      'Réservé à `DIRECTEUR` et `SECRETAIRE`, scopé à l’établissement. Seuls `classeId`, `dateNaissance`, `lieuNaissance` et `sexe` sont modifiables ici : `matricule`, `utilisateurId`, `statutInscription` et `motifRefus` sont ignorés (utilisez `POST /eleve/:id/valider` et `POST /eleve/:id/refuser`).',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(EleveReponseDto)
  @ApiErreursCrud({ notFound: 'Élève introuvable' })
  update(
    @Param('id') id: string,
    @Body() updateEleveDto: UpdateEleveDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.eleveService.update(id, updateEleveDto, user.etablissementId);
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE)
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer un dossier élève de son établissement' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Élève supprimé' })
  @ApiErreursCrud({ notFound: 'Élève introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.eleveService.remove(id, user.etablissementId);
  }
}
