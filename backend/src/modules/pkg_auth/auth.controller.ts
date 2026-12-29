import 'dotenv/config';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
} from '@nestjs/common';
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
import { MotDePasseOublieDto } from './dto/mot-de-passe-oublie.dto';
import { ReinitialiserMotDePasseDto } from './dto/reinitialiser-mot-de-passe.dto';
import {
  MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE,
  MESSAGE_LIEN_RESET_INVALIDE,
  MESSAGE_RESET_REUSSI,
} from './auth.service';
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

  @Throttle(buildAuthThrottleOptions())
  @Public()
  @Post('mot-de-passe-oublie')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Demander un lien de réinitialisation de mot de passe (public)',
    description:
      'Renvoie toujours le même message générique (anti-énumération de comptes), que l’adresse existe ou non et que le compte soit actif ou désactivé. Le lien envoie vers `APP_URL/reinitialisation-mot-de-passe?token=...` et contient un JWT de 30 minutes à usage unique (empreinte du hash du mot de passe actuel). L’email n’est envoyé que si `SMTP_HOST` et `SMTP_FROM` sont configurés. Hors production uniquement, le lien est également renvoyé dans `lienReinitialisation` si SMTP n’est pas configuré.',
  })
  @ApiOkResponse({
    description: 'Message générique anti-énumération',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE,
        },
        lienReinitialisation: {
          type: 'string',
          description:
            'Présent uniquement hors production quand SMTP n’est pas configuré et que le compte est actif',
          example:
            'http://localhost:5173/reinitialisation-mot-de-passe?token=eyJhbGciOi...',
        },
      },
      required: ['message'],
    },
  })
  @ApiBadRequestResponse({
    type: ApiErrorResponseDto,
    description: 'Email invalide ou etablissementId non UUID (contrat 5 clés)',
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorResponseDto,
    description: 'Trop de demandes de réinitialisation depuis cette adresse IP',
  })
  demanderReinitialisation(@Body() dto: MotDePasseOublieDto) {
    return this.authService.demanderReinitialisationMotDePasse(dto);
  }

  @Throttle(buildAuthThrottleOptions())
  @Public()
  @Post('reinitialiser-mot-de-passe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réinitialiser son mot de passe avec un jeton reçu (public)',
    description:
      'Vérifie le JWT de réinitialisation (`purpose: "reset-password"`, durée 30 min) et son usage unique via l’empreinte du hash du mot de passe actuel. Après réinitialisation, tous les jetons de réinitialisation précédents sont invalidés. La réponse ne contient ni jeton de session ni hash.',
  })
  @ApiOkResponse({
    description: 'Mot de passe réinitialisé avec succès',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: MESSAGE_RESET_REUSSI },
      },
      required: ['message'],
    },
  })
  @ApiBadRequestResponse({
    type: ApiErrorResponseDto,
    description:
      'Jeton invalide, expiré, déjà utilisé ou non destiné à la réinitialisation, ou nouveau mot de passe < 6 caractères',
    content: {
      'application/json': {
        example: {
          statusCode: 400,
          message: MESSAGE_LIEN_RESET_INVALIDE,
          error: 'Bad Request',
          timestamp: '2026-12-28T10:30:00.000Z',
          path: '/auth/reinitialiser-mot-de-passe',
        },
      },
    },
  })
  @ApiTooManyRequestsResponse({
    type: ApiErrorResponseDto,
    description:
      'Trop de tentatives de réinitialisation depuis cette adresse IP',
  })
  reinitialiserMotDePasse(@Body() dto: ReinitialiserMotDePasseDto) {
    return this.authService.reinitialiserMotDePasse(dto);
  }
}
