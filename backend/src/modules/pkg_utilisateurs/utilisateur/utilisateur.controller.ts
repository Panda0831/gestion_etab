import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RoleUtilisateur } from '@prisma/client';
import { UtilisateurService } from './utilisateur.service';
import { CreateUtilisateurDto } from './dto/create-utilisateur.dto';
import { UpdateUtilisateurDto } from './dto/update-utilisateur.dto';
import { StatutUtilisateurDto } from './dto/statut-utilisateur.dto';
import { QueryUtilisateurDto } from './dto/query-utilisateur.dto';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { UtilisateurReponseDto } from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const ROLES_CONSULTATION_LISTE: readonly RoleUtilisateur[] = [
  RoleUtilisateur.DIRECTEUR,
  RoleUtilisateur.SECRETAIRE,
  RoleUtilisateur.COMPTABLE,
];

@ApiTags('Utilisateurs')
@Controller('utilisateur')
export class UtilisateurController {
  constructor(private readonly utilisateurService: UtilisateurService) {}

  @Post()
  @Roles(RoleUtilisateur.DIRECTEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Créer un compte utilisateur (direction)',
    description:
      'Réservé au directeur. L’établissement est systématiquement celui du jeton JWT, jamais celui du corps de la requête. Le mot de passe est haché.',
  })
  @ApiCreeObjet(UtilisateurReponseDto, 'Utilisateur créé (sans mot de passe)')
  @ApiErreursCrud({
    conflict:
      'Un utilisateur avec cet email existe déjà dans cet établissement',
  })
  create(
    @Body() createUtilisateurDto: CreateUtilisateurDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.utilisateurService.create(
      createUtilisateurDto,
      user.etablissementId,
    );
  }

  @Get()
  @Roles(...ROLES_CONSULTATION_LISTE)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Lister et rechercher les utilisateurs de son établissement',
    description:
      'Réservé à la direction et à l’administration (directeur, secrétaire, comptable). Limité à l’établissement du jeton JWT, sans jamais exposer les mots de passe. Filtres cumulables : `search` (nom, prénom, email, téléphone, insensible à la casse), `role`, `roles` (séparés par des virgules, prioritaire sur `role`) et `actif` (`true`/`false`).',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    example: 'rakoto',
    description:
      'Recherche insensible à la casse sur nom, prénom, email et téléphone (max 100 caractères)',
  })
  @ApiQuery({
    name: 'role',
    required: false,
    enum: RoleUtilisateur,
    description: 'Filtrer sur un seul rôle',
  })
  @ApiQuery({
    name: 'roles',
    required: false,
    type: String,
    example: 'PROFESSEUR,SECRETAIRE',
    description:
      'Liste de rôles séparés par des virgules (prioritaire sur `role`)',
  })
  @ApiQuery({
    name: 'actif',
    required: false,
    type: Boolean,
    example: true,
    description:
      'Filtrer sur les comptes actifs (`true`) ou désactivés (`false`)',
  })
  @ApiListeDe(
    UtilisateurReponseDto,
    'Liste des utilisateurs de l’établissement connecté',
  )
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryUtilisateurDto = {},
  ) {
    return this.utilisateurService.findAll(user.etablissementId, query ?? {});
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({
    summary: 'Récupérer un utilisateur par son ID (UUID)',
    description:
      'Accessible à la direction / l’administration pour tout compte de leur établissement, ou à tout utilisateur pour consulter son propre compte.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(UtilisateurReponseDto, 'Utilisateur trouvé')
  @ApiErreursCrud({ notFound: 'Utilisateur introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    const estAdministration = ROLES_CONSULTATION_LISTE.includes(
      user.role as RoleUtilisateur,
    );
    if (!estAdministration && user.sub !== id) {
      throw new ForbiddenException(
        'Accès réservé à l’administration ou au titulaire du compte',
      );
    }
    return this.utilisateurService.findOne(id, user.etablissementId);
  }

  @Patch(':id/statut')
  @Roles(RoleUtilisateur.DIRECTEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Activer ou désactiver un compte utilisateur',
    description:
      'Réservé au directeur de l’établissement du compte cible. Un compte désactivé (`actif = false`) ne peut plus se connecter (`401` sur `/auth/login` et `/auth/token`). Un directeur ne peut pas désactiver son propre compte.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(UtilisateurReponseDto, 'Statut du compte mis à jour')
  @ApiErreursCrud({
    notFound: 'Utilisateur introuvable dans cet établissement',
  })
  updateStatut(
    @Param('id') id: string,
    @Body() statutDto: StatutUtilisateurDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.utilisateurService.updateStatut(id, statutDto.actif, user);
  }

  @Patch(':id')
  @Roles(RoleUtilisateur.DIRECTEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Mettre à jour les informations d’un utilisateur',
    description:
      'Réservé au directeur, uniquement pour un compte de son établissement. Les champs `role`, `etablissementId` et `actif` ne sont pas modifiables par cette route.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(UtilisateurReponseDto, 'Utilisateur mis à jour')
  @ApiErreursCrud({
    notFound: 'Utilisateur introuvable',
    conflict:
      'Un utilisateur avec cet email existe déjà dans cet établissement',
  })
  update(
    @Param('id') id: string,
    @Body() updateUtilisateurDto: UpdateUtilisateurDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.utilisateurService.update(
      id,
      updateUtilisateurDto,
      user.etablissementId,
    );
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR)
  @ApiSecurise()
  @ApiOperation({
    summary: 'Supprimer un utilisateur',
    description:
      'Réservé au directeur, uniquement pour un compte de son établissement. Un directeur ne peut pas supprimer son propre compte.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(UtilisateurReponseDto, 'Utilisateur supprimé')
  @ApiErreursCrud({ notFound: 'Utilisateur introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.utilisateurService.remove(id, user);
  }
}
