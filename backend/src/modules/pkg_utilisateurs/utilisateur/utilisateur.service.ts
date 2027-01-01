import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../../prisma/prisma.service';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateUtilisateurDto } from './dto/create-utilisateur.dto';
import { UpdateUtilisateurDto } from './dto/update-utilisateur.dto';
import { QueryUtilisateurDto } from './dto/query-utilisateur.dto';

const SALT_ROUNDS = 10;

const SELECT_ETABLISSEMENT_RESUME = {
  id: true,
  nom: true,
  type: true,
} as const;

@Injectable()
export class UtilisateurService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    createUtilisateurDto: CreateUtilisateurDto,
    etablissementId: string,
  ) {
    await this.verifierEmailDisponible(
      etablissementId,
      createUtilisateurDto.email,
    );

    const hashedPassword = await bcrypt.hash(
      createUtilisateurDto.motDePasse,
      SALT_ROUNDS,
    );

    try {
      const user = await this.prisma.utilisateur.create({
        data: {
          etablissementId,
          email: createUtilisateurDto.email,
          motDePasse: hashedPassword,
          nom: createUtilisateurDto.nom,
          prenom: createUtilisateurDto.prenom,
          telephone: createUtilisateurDto.telephone,
          role: createUtilisateurDto.role,
        },
        include: {
          etablissement: { select: SELECT_ETABLISSEMENT_RESUME },
        },
      });
      return this.sanitize(user);
    } catch (erreur) {
      this.relancerConflitEmail(erreur);
    }
  }

  async findAll(etablissementId: string, filtres: QueryUtilisateurDto = {}) {
    const where: Prisma.UtilisateurWhereInput = { etablissementId };

    if (filtres.roles && filtres.roles.length > 0) {
      where.role = { in: filtres.roles };
    } else if (filtres.role) {
      where.role = filtres.role;
    }

    if (typeof filtres.actif === 'boolean') {
      where.actif = filtres.actif;
    }

    const recherche = filtres.search?.trim();
    if (recherche) {
      where.OR = [
        { nom: { contains: recherche, mode: 'insensitive' } },
        { prenom: { contains: recherche, mode: 'insensitive' } },
        { email: { contains: recherche, mode: 'insensitive' } },
        { telephone: { contains: recherche, mode: 'insensitive' } },
      ];
    }

    const users = await this.prisma.utilisateur.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        etablissement: { select: SELECT_ETABLISSEMENT_RESUME },
      },
    });
    return users.map((user) => this.sanitize(user));
  }

  async findOne(id: string, etablissementId: string) {
    if (!isUUID(id)) {
      throw new BadRequestException('Identifiant utilisateur invalide');
    }
    const utilisateur = await this.prisma.utilisateur.findFirst({
      where: { id, etablissementId },
      include: {
        etablissement: { select: SELECT_ETABLISSEMENT_RESUME },
        eleve: true,
        parent: true,
      },
    });
    if (!utilisateur) {
      throw new NotFoundException('Utilisateur introuvable');
    }
    return this.sanitize(utilisateur);
  }

  async update(
    id: string,
    updateUtilisateurDto: UpdateUtilisateurDto,
    etablissementId: string,
  ) {
    await this.findOne(id, etablissementId);

    const data: Prisma.UtilisateurUpdateInput = {};
    if (updateUtilisateurDto.nom !== undefined) {
      data.nom = updateUtilisateurDto.nom;
    }
    if (updateUtilisateurDto.prenom !== undefined) {
      data.prenom = updateUtilisateurDto.prenom;
    }
    if (updateUtilisateurDto.telephone !== undefined) {
      data.telephone = updateUtilisateurDto.telephone;
    }
    if (updateUtilisateurDto.email !== undefined) {
      await this.verifierEmailDisponible(
        etablissementId,
        updateUtilisateurDto.email,
      );
      data.email = updateUtilisateurDto.email;
    }
    if (updateUtilisateurDto.motDePasse) {
      data.motDePasse = await bcrypt.hash(
        updateUtilisateurDto.motDePasse,
        SALT_ROUNDS,
      );
    }

    try {
      const user = await this.prisma.utilisateur.update({
        where: { id },
        data,
        include: {
          etablissement: { select: SELECT_ETABLISSEMENT_RESUME },
        },
      });
      return this.sanitize(user);
    } catch (erreur) {
      this.relancerConflitEmail(erreur);
    }
  }

  async remove(id: string, utilisateurConnecte: JwtPayload) {
    await this.findOne(id, utilisateurConnecte.etablissementId);
    if (id === utilisateurConnecte.sub) {
      throw new BadRequestException(
        'Vous ne pouvez pas supprimer votre propre compte',
      );
    }
    const deleted = await this.prisma.utilisateur.delete({
      where: { id },
    });
    return this.sanitize(deleted);
  }

  async updateStatut(
    id: string,
    actif: boolean,
    utilisateurConnecte: JwtPayload,
  ) {
    await this.findOne(id, utilisateurConnecte.etablissementId);

    if (!actif && id === utilisateurConnecte.sub) {
      throw new BadRequestException(
        'Vous ne pouvez pas désactiver votre propre compte',
      );
    }

    const user = await this.prisma.utilisateur.update({
      where: { id },
      data: { actif },
      include: {
        etablissement: { select: SELECT_ETABLISSEMENT_RESUME },
      },
    });
    return this.sanitize(user);
  }

  private async verifierEmailDisponible(
    etablissementId: string,
    email: string,
  ): Promise<void> {
    const existant = await this.prisma.utilisateur.findFirst({
      where: { etablissementId, email },
      select: { id: true },
    });
    if (existant) {
      throw new ConflictException(
        'Un utilisateur avec cet email existe déjà dans cet établissement',
      );
    }
  }

  private relancerConflitEmail(erreur: unknown): never {
    if (
      erreur instanceof Prisma.PrismaClientKnownRequestError &&
      erreur.code === 'P2002'
    ) {
      throw new ConflictException(
        'Un utilisateur avec cet email existe déjà dans cet établissement',
      );
    }
    throw erreur;
  }

  private sanitize<T extends { motDePasse?: string }>(user: T) {
    const safeUser = { ...user };
    delete safeUser.motDePasse;
    return safeUser;
  }
}
