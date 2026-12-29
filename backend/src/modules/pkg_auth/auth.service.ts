import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Utilisateur } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../prisma/prisma.service';
import {
  PURPOSE_RESET_PASSWORD,
  RESET_PASSWORD_EXPIRES_IN,
} from './auth.constants';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfilDto } from './dto/update-profil.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { MotDePasseOublieDto } from './dto/mot-de-passe-oublie.dto';
import { ReinitialiserMotDePasseDto } from './dto/reinitialiser-mot-de-passe.dto';

const SALT_ROUNDS = 10;
const LONGUEUR_EMPREINTE_RESET = 32;

export const MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE =
  'Si un compte actif correspond à cette adresse, les instructions de réinitialisation ont été envoyées.';
export const MESSAGE_LIEN_RESET_INVALIDE =
  'Ce lien de réinitialisation est invalide ou a expiré';
export const MESSAGE_LIEN_RESET_UTILISE =
  'Ce lien de réinitialisation a déjà été utilisé ou n’est plus valide';
export const MESSAGE_RESET_REUSSI =
  'Mot de passe réinitialisé avec succès. Vous pouvez maintenant vous connecter.';

interface ResetPasswordTokenPayload {
  sub: string;
  purpose: string;
  fp: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private transporter: nodemailer.Transporter | null = null;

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

  /**
   * Génère (et envoie par email si SMTP est configuré) un lien de réinitialisation.
   *
   * - La réponse `message` est **strictement identique** que le compte existe, soit actif,
   *   inexistant ou désactivé (protection contre l'énumération de comptes).
   * - Hors production uniquement, lorsque SMTP n'est pas configuré, le lien est aussi
   *   renvoyé dans la réponse (`lienReinitialisation`) pour permettre les tests locaux.
   */
  async demanderReinitialisationMotDePasse(
    dto: MotDePasseOublieDto,
  ): Promise<{ message: string; lienReinitialisation?: string }> {
    const user = dto.etablissementId
      ? await this.prisma.utilisateur.findUnique({
          where: {
            etablissementId_email: {
              etablissementId: dto.etablissementId,
              email: dto.email,
            },
          },
        })
      : await this.prisma.utilisateur.findFirst({
          where: { email: dto.email },
        });

    if (!user || !user.actif) {
      return { message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE };
    }

    const token = await this.jwtService.signAsync(
      {
        sub: user.id,
        purpose: PURPOSE_RESET_PASSWORD,
        fp: this.empreinteMotDePasse(user.motDePasse),
        jti: randomUUID(),
      },
      { expiresIn: RESET_PASSWORD_EXPIRES_IN },
    );

    const appUrl = (process.env.APP_URL || 'http://localhost:5173').replace(
      /\/+$/,
      '',
    );
    const lien = `${appUrl}/reinitialisation-mot-de-passe?token=${encodeURIComponent(token)}`;

    const smtpConfigure = this.smtpConfigure;
    if (smtpConfigure) {
      await this.envoyerEmailReinitialisation(user.email, user.prenom, lien);
    }

    if (!smtpConfigure && process.env.NODE_ENV !== 'production') {
      return {
        message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE,
        lienReinitialisation: lien,
      };
    }

    return { message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE };
  }

  /**
   * Réinitialise le mot de passe à partir d'un jeton de réinitialisation valide.
   *
   * L'usage unique est garanti sans migration par l'empreinte `fp` du hash du mot de passe
   * au moment de l'émission : dès que le mot de passe change, tous les anciens jetons deviennent invalides.
   */
  async reinitialiserMotDePasse(
    dto: ReinitialiserMotDePasseDto,
  ): Promise<{ message: string }> {
    let payload: Partial<ResetPasswordTokenPayload>;
    try {
      payload = await this.jwtService.verifyAsync<
        Partial<ResetPasswordTokenPayload>
      >(dto.token);
    } catch {
      throw new BadRequestException(MESSAGE_LIEN_RESET_INVALIDE);
    }

    if (
      payload.purpose !== PURPOSE_RESET_PASSWORD ||
      typeof payload.sub !== 'string' ||
      typeof payload.fp !== 'string'
    ) {
      throw new BadRequestException(MESSAGE_LIEN_RESET_INVALIDE);
    }

    const user = await this.prisma.utilisateur.findUnique({
      where: { id: payload.sub },
    });
    if (!user || !user.actif) {
      throw new BadRequestException(MESSAGE_LIEN_RESET_INVALIDE);
    }

    const empreinteActuelle = this.empreinteMotDePasse(user.motDePasse);
    if (!this.empreintesEgales(empreinteActuelle, payload.fp)) {
      throw new BadRequestException(MESSAGE_LIEN_RESET_UTILISE);
    }

    const hashedPassword = await bcrypt.hash(
      dto.nouveauMotDePasse,
      SALT_ROUNDS,
    );
    await this.prisma.utilisateur.update({
      where: { id: user.id },
      data: { motDePasse: hashedPassword },
    });

    return { message: MESSAGE_RESET_REUSSI };
  }

  private empreinteMotDePasse(hashMotDePasse: string): string {
    return createHash('sha256')
      .update(hashMotDePasse)
      .digest('hex')
      .slice(0, LONGUEUR_EMPREINTE_RESET);
  }

  private empreintesEgales(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length || bufA.length === 0) {
      return false;
    }
    return timingSafeEqual(bufA, bufB);
  }

  private get smtpConfigure(): boolean {
    return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
  }

  private getTransporter(): nodemailer.Transporter {
    if (!this.transporter) {
      const user = process.env.SMTP_USER;
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: process.env.SMTP_SECURE === 'true',
        ...(user
          ? { auth: { user, pass: process.env.SMTP_PASSWORD ?? '' } }
          : {}),
      });
    }
    return this.transporter;
  }

  private async envoyerEmailReinitialisation(
    destinataire: string,
    prenom: string,
    lien: string,
  ): Promise<void> {
    const sujet = 'Réinitialisation de votre mot de passe — EduGest';
    const texte = [
      `Bonjour ${prenom},`,
      '',
      'Vous avez demandé la réinitialisation de votre mot de passe EduGest.',
      'Cliquez sur le lien ci-dessous (valable 30 minutes et utilisable une seule fois) :',
      lien,
      '',
      'Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet email.',
    ].join('\n');

    try {
      await this.getTransporter().sendMail({
        from: process.env.SMTP_FROM,
        to: destinataire,
        subject: sujet,
        text: texte,
      });
    } catch (err) {
      // Ne jamais exposer l'erreur SMTP au client ni journaliser le lien (contient le jeton).
      this.logger.warn(
        `Envoi de l'email de réinitialisation impossible pour ${destinataire} : ${(err as Error).message}`,
      );
    }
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
