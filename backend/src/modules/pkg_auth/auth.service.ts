import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Utilisateur } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfilDto } from './dto/update-profil.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

const SALT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(registerDto: RegisterDto) {
    const existing = await this.prisma.utilisateur.findUnique({
      where: {
        etablissementId_email: {
          etablissementId: registerDto.etablissementId,
          email: registerDto.email,
        },
      },
    });
    if (existing) {
      throw new ConflictException('Un utilisateur avec cet email existe déjà');
    }

    const hashedPassword = await bcrypt.hash(
      registerDto.motDePasse,
      SALT_ROUNDS,
    );

    const user = await this.prisma.utilisateur.create({
      data: {
        etablissementId: registerDto.etablissementId,
        email: registerDto.email,
        motDePasse: hashedPassword,
        nom: registerDto.nom,
        prenom: registerDto.prenom,
        telephone: registerDto.telephone,
        role: registerDto.role,
      },
    });

    return this.buildAuthResponse(user);
  }

  async login(loginDto: LoginDto) {
    const user = await this.findByCredentials(loginDto);
    if (!user) {
      throw new UnauthorizedException('Email ou mot de passe invalide');
    }
    return this.buildAuthResponse(user);
  }

  async issueToken(loginDto: LoginDto) {
    const user = await this.findByCredentials(loginDto);
    if (!user) {
      throw new UnauthorizedException('Email ou mot de passe invalide');
    }
    const payload = this.buildPayload(user);
    const accessToken = await this.jwtService.signAsync(payload);
    const decoded = await this.jwtService.verifyAsync<{ exp?: number }>(
      accessToken,
    );
    const expiresIn = decoded.exp
      ? decoded.exp - Math.floor(Date.now() / 1000)
      : undefined;
    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
    };
  }

  async profile(userId: string) {
    const user = await this.prisma.utilisateur.findUnique({
      where: { id: userId },
      include: {
        etablissement: { select: { id: true, nom: true, type: true } },
        eleve: true,
        parent: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }
    return this.sanitize(user);
  }

  /**
   * Met à jour les informations personnelles du compte connecté (`nom`, `prenom`, `telephone`).
   * Ne modifie jamais `email`, `role`, `etablissementId`, `motDePasse` ni `actif`.
   */
  async updateProfile(userId: string, updateProfilDto: UpdateProfilDto) {
    const user = await this.prisma.utilisateur.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }

    const data: Prisma.UtilisateurUpdateInput = {};
    if (updateProfilDto.nom !== undefined) {
      const nomNettoye = updateProfilDto.nom.trim();
      if (!nomNettoye) {
        throw new BadRequestException('Le nom ne doit pas être vide');
      }
      data.nom = nomNettoye;
    }
    if (updateProfilDto.prenom !== undefined) {
      const prenomNettoye = updateProfilDto.prenom.trim();
      if (!prenomNettoye) {
        throw new BadRequestException('Le prénom ne doit pas être vide');
      }
      data.prenom = prenomNettoye;
    }
    if (updateProfilDto.telephone !== undefined) {
      const telephoneNettoye = updateProfilDto.telephone.trim();
      data.telephone = telephoneNettoye.length > 0 ? telephoneNettoye : null;
    }

    const updated = await this.prisma.utilisateur.update({
      where: { id: userId },
      data,
      include: {
        etablissement: { select: { id: true, nom: true, type: true } },
        eleve: true,
        parent: true,
      },
    });
    return this.sanitize(updated);
  }

  /**
   * Change le mot de passe du compte connecté après vérification du mot de passe actuel.
   * Un mot de passe actuel erroné lève un 400 (et non un 401 afin de ne pas invalider la session JWT).
   */
  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.utilisateur.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }

    const motDePasseValide = await bcrypt.compare(
      changePasswordDto.motDePasseActuel,
      user.motDePasse,
    );
    if (!motDePasseValide) {
      throw new BadRequestException('Le mot de passe actuel est incorrect');
    }

    const memeMotDePasse = await bcrypt.compare(
      changePasswordDto.nouveauMotDePasse,
      user.motDePasse,
    );
    if (memeMotDePasse) {
      throw new BadRequestException(
        'Le nouveau mot de passe doit être différent du mot de passe actuel',
      );
    }

    const hashedPassword = await bcrypt.hash(
      changePasswordDto.nouveauMotDePasse,
      SALT_ROUNDS,
    );

    await this.prisma.utilisateur.update({
      where: { id: userId },
      data: { motDePasse: hashedPassword },
    });

    return { message: 'Mot de passe modifié avec succès' };
  }

  private async findByCredentials(
    loginDto: LoginDto,
  ): Promise<Utilisateur | null> {
    const user = loginDto.etablissementId
      ? await this.prisma.utilisateur.findUnique({
          where: {
            etablissementId_email: {
              etablissementId: loginDto.etablissementId,
              email: loginDto.email,
            },
          },
        })
      : await this.prisma.utilisateur.findFirst({
          where: { email: loginDto.email },
        });

    if (!user) {
      return null;
    }

    const valid = await bcrypt.compare(loginDto.motDePasse, user.motDePasse);
    if (!valid) {
      return null;
    }

    if (!user.actif) {
      throw new UnauthorizedException(
        'Ce compte est désactivé. Veuillez contacter la direction de l’établissement.',
      );
    }

    await this.prisma.utilisateur.update({
      where: { id: user.id },
      data: { derniereConnexion: new Date() },
    });

    return user;
  }

  private buildPayload(user: Utilisateur) {
    return {
      sub: user.id,
      email: user.email,
      role: user.role,
      etablissementId: user.etablissementId,
    };
  }

  private async buildAuthResponse(user: Utilisateur) {
    return {
      accessToken: await this.jwtService.signAsync(this.buildPayload(user)),
      utilisateur: this.sanitize(user),
    };
  }

  private sanitize(user: Utilisateur) {
    const { motDePasse: _motDePasse, ...safeUser } = user;
    void _motDePasse;
    return safeUser;
  }
}
