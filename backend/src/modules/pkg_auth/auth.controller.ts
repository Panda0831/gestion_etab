import 'dotenv/config';
import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfilDto } from './dto/update-profil.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ApiErrorResponseDto } from '../../common/swagger/api-error-response.dto';
import { buildAuthThrottleOptions } from '../../common/security/security-config';
import {
  AuthReponseDto,
  UtilisateurReponseDto,
} from '../../common/swagger/response-schemas';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Throttle(buildAuthThrottleOptions())
  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Créer un compte utilisateur',
    description:
      'Inscription publique. Le mot de passe est haché avant enregistrement ; la réponse contient le jeton JWT et l’utilisateur (sans mot de passe).',
  })
  @ApiOkResponse({
    description: 'Compte créé et authentifié',
    type: AuthReponseDto,
  })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description: 'Un compte avec cet email existe déjà dans cet établissement',
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorResponseDto,
    description: 'Trop de tentatives d’inscription depuis cette adresse IP',
  })
  register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Throttle(buildAuthThrottleOptions())
  @Public()
  @Post('login')
  @ApiOperation({
    summary: 'Se connecter et obtenir un token JWT',
    description:
      '`etablissementId` est requis si l’adresse email est utilisée dans plusieurs établissements.',
  })
  @ApiOkResponse({
    description: 'Authentification réussie',
    type: AuthReponseDto,
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorResponseDto,
    description: 'Identifiants invalides ou compte désactivé',
    content: {
      'application/json': {
        example: {
          statusCode: 401,
          message: 'Identifiants invalides',
          error: 'Unauthorized',
          timestamp: '2026-12-28T10:30:00.000Z',
          path: '/auth/login',
        },
      },
    },
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorResponseDto,
    description: 'Trop de tentatives de connexion depuis cette adresse IP',
  })
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Throttle(buildAuthThrottleOptions())
  @Public()
  @Post('token')
  @ApiOperation({
    summary: 'Générer un token JWT (accès direct)',
    description:
      'Alias de connexion retournant uniquement le jeton et le profil.',
  })
  @ApiOkResponse({ description: 'Jeton généré', type: AuthReponseDto })
  @ApiUnauthorizedResponse({
    type: ApiErrorResponseDto,
    description: 'Identifiants invalides ou compte désactivé',
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorResponseDto,
    description: 'Trop de demandes de jeton depuis cette adresse IP',
  })
  token(@Body() loginDto: LoginDto) {
    return this.authService.issueToken(loginDto);
  }

  @Get('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: "Récupérer le profil de l'utilisateur connecté" })
  @ApiOkResponse({
    description: 'Profil de l’utilisateur authentifié (sans mot de passe)',
    type: UtilisateurReponseDto,
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorResponseDto,
    description: 'Token manquant, invalide ou expiré',
  })
  profile(@CurrentUser('sub') userId: string) {
    return this.authService.profile(userId);
  }

  @Patch('profile')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Modifier son propre profil (nom, prénom, téléphone)',
    description:
      'Accessible à tout utilisateur authentifié. Seuls `nom`, `prenom` et `telephone` peuvent être modifiés : `role`, `email`, `etablissementId`, `motDePasse` et `actif` sont ignorés. La réponse ne contient jamais `motDePasse`.',
  })
  @ApiOkResponse({
    description: 'Profil mis à jour (sans mot de passe)',
    type: UtilisateurReponseDto,
  })
  @ApiBadRequestResponse({
    type: ApiErrorResponseDto,
    description: 'Données de profil invalides (champs vides ou trop longs)',
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorResponseDto,
    description: 'Jeton JWT manquant, invalide ou expiré',
  })
  updateProfile(
    @CurrentUser('sub') userId: string,
    @Body() updateProfilDto: UpdateProfilDto,
  ) {
    return this.authService.updateProfile(userId, updateProfilDto);
  }

  @Patch('password')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Changer son propre mot de passe',
    description:
      'Vérifie `motDePasseActuel` avec bcrypt avant d’enregistrer le nouveau mot de passe haché. Un mot de passe actuel erroné renvoie `400` (la session JWT en cours reste valide). Renvoie un message de confirmation sans jeton ni hash.',
  })
  @ApiOkResponse({
    description: 'Mot de passe modifié avec succès',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Mot de passe modifié avec succès',
        },
      },
      required: ['message'],
    },
  })
  @ApiBadRequestResponse({
    type: ApiErrorResponseDto,
    description:
      'Mot de passe actuel incorrect, nouveau mot de passe identique à l’actuel ou trop court (< 6 caractères)',
    content: {
      'application/json': {
        example: {
          statusCode: 400,
          message: 'Le mot de passe actuel est incorrect',
          error: 'Bad Request',
          timestamp: '2026-12-28T10:30:00.000Z',
          path: '/auth/password',
        },
      },
    },
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorResponseDto,
    description: 'Jeton JWT manquant, invalide ou expiré',
  })
  changePassword(
    @CurrentUser('sub') userId: string,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(userId, changePasswordDto);
  }
}
