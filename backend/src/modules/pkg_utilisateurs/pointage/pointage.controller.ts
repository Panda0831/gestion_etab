import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  Query,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { RoleUtilisateur, StatutPointage } from '@prisma/client';
import { PointageService } from './pointage.service';
import { CreatePointageDto } from './dto/create-pointage.dto';
import { UpdatePointageDto } from './dto/update-pointage.dto';
import {
  LIMITE_POINTAGE_DEFAUT,
  QueryPointageDto,
} from './dto/query-pointage.dto';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_POINTAGE = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  professeurId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  datePointage: '2027-01-04T00:00:00.000Z',
  heureArrivee: '1970-01-01T07:30:00.000Z',
  heureDepart: '1970-01-01T16:30:00.000Z',
  statut: StatutPointage.PRESENT,
};

const EXEMPLE_PAGE_POINTAGE = {
  data: [EXEMPLE_POINTAGE],
  total: 1,
  page: 1,
  limit: LIMITE_POINTAGE_DEFAUT,
  totalPages: 1,
};

const ROLES_GESTION = [RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE];
const ROLES_LECTURE_DETAIL = [
  RoleUtilisateur.DIRECTEUR,
  RoleUtilisateur.SECRETAIRE,
  RoleUtilisateur.PROFESSEUR,
];

const API_QUERIES_POINTAGE = {
  date: {
    name: 'date',
    required: false,
    example: '2027-01-04',
    description:
      'Filtrer sur une date précise (YYYY-MM-DD, prioritaire sur la plage)',
  },
  dateDebut: {
    name: 'dateDebut',
    required: false,
    example: '2027-01-01',
    description: 'Début de période inclus (YYYY-MM-DD)',
  },
  dateFin: {
    name: 'dateFin',
    required: false,
    example: '2027-01-31',
    description: 'Fin de période incluse (YYYY-MM-DD)',
  },
  statut: {
    name: 'statut',
    required: false,
    enum: StatutPointage,
    description: 'Filtrer sur un statut de pointage',
  },
  page: {
    name: 'page',
    required: false,
    type: Number,
    example: 1,
    description: 'Numéro de page (>= 1, défaut 1)',
  },
  limit: {
    name: 'limit',
    required: false,
    type: Number,
    example: LIMITE_POINTAGE_DEFAUT,
    description: `Taille de page (1 à 100, défaut ${LIMITE_POINTAGE_DEFAUT})`,
  },
} as const;

@ApiTags('Pointage')
@Controller('pointage')
export class PointageController {
  constructor(private readonly pointageService: PointageService) {}

  @Post('moi/arrivee')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleUtilisateur.PROFESSEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Pointer mon arrivée (professeur connecté)',
    description:
      'Enregistre l’heure du serveur (UTC) comme heure d’arrivée du jour pour le professeur authentifié. Le statut est PRESENT ou RETARD selon `POINTAGE_HEURE_LIMITE_ARRIVEE` (défaut 07:30). Renvoie 409 si l’arrivée du jour est déjà enregistrée.',
  })
  @ApiOkResponse(ApiObjetGenerique('Arrivée enregistrée', EXEMPLE_POINTAGE))
  @ApiErreursCrud({
    conflict: 'Arrivée déjà enregistrée aujourd’hui pour ce professeur',
  })
  pointerArriveeMoi(@CurrentUser() user: JwtPayload) {
    return this.pointageService.pointerArriveeMoi(user);
  }

  @Post('moi/depart')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleUtilisateur.PROFESSEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Pointer mon départ (professeur connecté)',
    description:
      'Enregistre l’heure du serveur (UTC) comme heure de départ du jour pour le professeur authentifié. Exige une arrivée déjà enregistrée aujourd’hui (404 sinon) et refuse un second départ (400).',
  })
  @ApiOkResponse(
    ApiObjetGenerique('Départ enregistré', {
      ...EXEMPLE_POINTAGE,
      heureArrivee: '1970-01-01T07:20:00.000Z',
    }),
  )
  @ApiErreursCrud({
    notFound: 'Aucune arrivée enregistrée aujourd’hui',
  })
  pointerDepartMoi(@CurrentUser() user: JwtPayload) {
    return this.pointageService.pointerDepartMoi(user);
  }

  @Get('moi')
  @Roles(RoleUtilisateur.PROFESSEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Consulter mon historique de pointage (professeur connecté)',
    description:
      'Renvoie `{ data, total, page, limit, totalPages }` limité aux pointages du professeur authentifié (jamais ceux d’un collègue).',
  })
  @ApiQuery(API_QUERIES_POINTAGE.date)
  @ApiQuery(API_QUERIES_POINTAGE.dateDebut)
  @ApiQuery(API_QUERIES_POINTAGE.dateFin)
  @ApiQuery(API_QUERIES_POINTAGE.statut)
  @ApiQuery(API_QUERIES_POINTAGE.page)
  @ApiQuery(API_QUERIES_POINTAGE.limit)
  @ApiOkResponse(
    ApiObjetGenerique(
      'Historique de pointage du professeur',
      EXEMPLE_PAGE_POINTAGE,
    ),
  )
  findMoi(
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryPointageDto = {},
  ) {
    return this.pointageService.findMoi(user, query ?? {});
  }

  @Get('professeur/:professeurId')
  @Roles(...ROLES_GESTION)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Historique de pointage d’un professeur (direction / secrétariat)',
    description:
      'Renvoie `{ data, total, page, limit, totalPages }` pour un professeur de l’établissement du jeton (404 si le professeur appartient à un autre établissement).',
  })
  @ApiParam({
    name: 'professeurId',
    description: 'Identifiant UUID du professeur',
    format: 'uuid',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiQuery(API_QUERIES_POINTAGE.date)
  @ApiQuery(API_QUERIES_POINTAGE.dateDebut)
  @ApiQuery(API_QUERIES_POINTAGE.dateFin)
  @ApiQuery(API_QUERIES_POINTAGE.statut)
  @ApiQuery(API_QUERIES_POINTAGE.page)
  @ApiQuery(API_QUERIES_POINTAGE.limit)
  @ApiOkResponse(
    ApiObjetGenerique(
      'Historique de pointage du professeur',
      EXEMPLE_PAGE_POINTAGE,
    ),
  )
  @ApiErreursCrud({ notFound: 'Professeur introuvable dans cet établissement' })
  findByProfesseur(
    @Param('professeurId') professeurId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryPointageDto = {},
  ) {
    return this.pointageService.findByProfesseur(
      professeurId,
      user,
      query ?? {},
    );
  }

  @Post()
  @Roles(...ROLES_GESTION)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Enregistrer un pointage de présence (direction / secrétariat)',
    description:
      'Enregistre manuellement un pointage pour un professeur de l’établissement du jeton. Le statut est calculé (PRESENT/RETARD) selon l’heure d’arrivée sauf ABSENT explicite ou statut fourni. Un seul pointage par professeur et par jour (409 sinon).',
  })
  @ApiCreeGenerique('Pointage enregistré', EXEMPLE_POINTAGE)
  @ApiErreursCrud({
    notFound: 'Professeur introuvable dans cet établissement',
    conflict: 'Un pointage existe déjà pour cet enseignant à cette date',
  })
  create(
    @Body() createPointageDto: CreatePointageDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.pointageService.create(createPointageDto, user);
  }

  @Get()
  @Roles(...ROLES_GESTION)
  @ApiSecurise()
  @ApiOperation({
    summary:
      'Lister les pointages de l’établissement (direction / secrétariat)',
    description:
      'Renvoie `{ data, total, page, limit, totalPages }` limité à l’établissement du jeton, sans jamais exposer `motDePasse` dans les informations professeur.',
  })
  @ApiQuery(API_QUERIES_POINTAGE.date)
  @ApiQuery(API_QUERIES_POINTAGE.dateDebut)
  @ApiQuery(API_QUERIES_POINTAGE.dateFin)
  @ApiQuery({
    name: 'professeurId',
    required: false,
    format: 'uuid',
    description: 'Filtrer sur un professeur de l’établissement',
  })
  @ApiQuery(API_QUERIES_POINTAGE.statut)
  @ApiQuery(API_QUERIES_POINTAGE.page)
  @ApiQuery(API_QUERIES_POINTAGE.limit)
  @ApiOkResponse(ApiObjetGenerique('Page de pointages', EXEMPLE_PAGE_POINTAGE))
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryPointageDto = {},
  ) {
    return this.pointageService.findAll(user, query ?? {});
  }

  @Get(':id')
  @Roles(...ROLES_LECTURE_DETAIL)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Consulter un pointage',
    description:
      'Accessible à la direction / au secrétariat pour tout pointage de leur établissement, et à un professeur pour son propre pointage uniquement (404 sinon).',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Pointage trouvé', EXEMPLE_POINTAGE))
  @ApiErreursCrud({ notFound: 'Pointage introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.pointageService.findOne(id, user);
  }

  @Patch(':id')
  @Roles(...ROLES_GESTION)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Modifier un pointage (direction / secrétariat)',
    description:
      'Modifie `datePointage`, `heureArrivee`, `heureDepart` ou `statut` d’un pointage de l’établissement. `professeurId` n’est pas modifiable.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Pointage mis à jour', EXEMPLE_POINTAGE))
  @ApiErreursCrud({
    notFound: 'Pointage introuvable',
    conflict: 'Un pointage existe déjà pour ce professeur à cette date',
  })
  update(
    @Param('id') id: string,
    @Body() updatePointageDto: UpdatePointageDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.pointageService.update(id, updatePointageDto, user);
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Supprimer un pointage (directeur uniquement)',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Pointage supprimé' })
  @ApiErreursCrud({ notFound: 'Pointage introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.pointageService.remove(id, user);
  }
}
