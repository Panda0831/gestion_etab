import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ApiErrorResponseDto } from '../../common/swagger/api-error-response.dto';
import {
  AuthReponseDto,
  UtilisateurReponseDto,
} from '../../common/swagger/response-schemas';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Créer un compte utilisateur',
    description:
      'Inscription publique. Le mot de passe est haché avant enregistrement ; la réponse contient le jeton JWT et l’utilisateur (sans mot de passe).',
  })
  @ApiOkResponse({ description: 'Compte créé et authentifié', type: AuthReponseDto })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description: 'Un compte avec cet email existe déjà dans cet établissement',
  })
  register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Public()
  @Post('login')
  @ApiOperation({
    summary: 'Se connecter et obtenir un token JWT',
    description:
      '`etablissementId` est requis si l’adresse email est utilisée dans plusieurs établissements.',
  })
  @ApiOkResponse({ description: 'Authentification réussie', type: AuthReponseDto })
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
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Public()
  @Post('token')
  @ApiOperation({
    summary: 'Générer un token JWT (accès direct)',
    description: 'Alias de connexion retournant uniquement le jeton et le profil.',
  })
  @ApiOkResponse({ description: 'Jeton généré', type: AuthReponseDto })
  @ApiUnauthorizedResponse({
    type: ApiErrorResponseDto,
    description: 'Identifiants invalides',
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
}
