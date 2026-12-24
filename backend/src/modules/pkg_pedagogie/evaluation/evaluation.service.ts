import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Periode, Prisma, RoleUtilisateur, TypeEvaluation } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateEvaluationDto } from './dto/create-evaluation.dto';
import { UpdateEvaluationDto } from './dto/update-evaluation.dto';

const EVALUATION_INCLUDE = {
  matiere: true,
  classe: true,
  professeur: { select: { id: true, nom: true, prenom: true } },
  notes: true,
};

export interface EvaluationFilters {
  classeId?: string;
  matiereId?: string;
  professeurId?: string;
  periode?: Periode;
  numeroPeriode?: number;
}

@Injectable()
export class EvaluationService {
  constructor(private readonly prisma: PrismaService) {}

  private assertWriteRole(user: JwtPayload) {
    if (
      user.role !== RoleUtilisateur.PROFESSEUR &&
      user.role !== RoleUtilisateur.DIRECTEUR
    ) {
      throw new ForbiddenException(
        'Seul un professeur ou le directeur peut gérer les évaluations',
      );
    }
  }

  private scope(user: JwtPayload): Prisma.EvaluationWhereInput {
    return {
      classe: {
        niveau: { etablissementId: user.etablissementId },
        ...(user.role === RoleUtilisateur.ELEVE
          ? { eleves: { some: { utilisateurId: user.sub } } }
          : {}),
        ...(user.role === RoleUtilisateur.PARENT
          ? { eleves: { some: { parent: { utilisateurId: user.sub } } } }
          : {}),
      },
      ...(user.role === RoleUtilisateur.PROFESSEUR
        ? { professeurId: user.sub }
        : {}),
    };
  }

  private async assertReferences(
    dto: Partial<CreateEvaluationDto>,
    user: JwtPayload,
  ) {
    if (dto.classeId) {
      const classe = await this.prisma.classe.findUnique({
        where: { id: dto.classeId },
        include: { niveau: { select: { etablissementId: true } } },
      });
      if (!classe || classe.niveau.etablissementId !== user.etablissementId) {
        throw new NotFoundException(
          `Classe ${dto.classeId} introuvable dans cet établissement`,
        );
      }
    }

    if (dto.matiereId) {
      const matiere = await this.prisma.matiere.findFirst({
        where: { id: dto.matiereId, etablissementId: user.etablissementId },
      });
      if (!matiere) {
        throw new NotFoundException(
          `Matière ${dto.matiereId} introuvable dans cet établissement`,
        );
      }
    }

    if (dto.professeurId) {
      const professeur = await this.prisma.utilisateur.findFirst({
        where: {
          id: dto.professeurId,
          etablissementId: user.etablissementId,
          role: RoleUtilisateur.PROFESSEUR,
        },
      });
      if (!professeur) {
        throw new BadRequestException(
          'Le professeur doit appartenir à cet établissement',
        );
      }
    }
  }

  async create(dto: CreateEvaluationDto, user: JwtPayload) {
    this.assertWriteRole(user);

    const professeurId =
      user.role === RoleUtilisateur.PROFESSEUR
        ? user.sub
        : (dto.professeurId ?? user.sub);

    await this.assertReferences(
      { ...dto, professeurId },
      user,
    );

    return this.prisma.evaluation.create({
      data: {
        matiereId: dto.matiereId,
        classeId: dto.classeId,
        professeurId,
        titre: dto.titre,
        type: dto.type as TypeEvaluation,
        coefficient: dto.coefficient ?? 1,
        periode: dto.periode as Periode,
        numeroPeriode: dto.numeroPeriode,
        dateEvaluation: new Date(dto.dateEvaluation),
      },
      include: EVALUATION_INCLUDE,
    });
  }

  findAll(user: JwtPayload, filters: EvaluationFilters = {}) {
    return this.prisma.evaluation.findMany({
      where: {
        ...this.scope(user),
        ...(filters.classeId ? { classeId: filters.classeId } : {}),
        ...(filters.matiereId ? { matiereId: filters.matiereId } : {}),
        ...(filters.professeurId ? { professeurId: filters.professeurId } : {}),
        ...(filters.periode ? { periode: filters.periode } : {}),
        ...(filters.numeroPeriode
          ? { numeroPeriode: filters.numeroPeriode }
          : {}),
      },
      include: EVALUATION_INCLUDE,
      orderBy: [{ dateEvaluation: 'desc' }, { titre: 'asc' }],
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.evaluation.findFirst({
      where: { id, ...this.scope(user) },
      include: EVALUATION_INCLUDE,
    });
    if (!item) {
      throw new NotFoundException(`Évaluation avec ID ${id} non trouvée`);
    }
    return item;
  }

  async update(id: string, dto: UpdateEvaluationDto, user: JwtPayload) {
    this.assertWriteRole(user);
    await this.findOne(id, user);

    if (user.role === RoleUtilisateur.PROFESSEUR && dto.professeurId) {
      throw new ForbiddenException(
        'Un professeur ne peut pas réattribuer une évaluation',
      );
    }

    await this.assertReferences(dto, user);

    return this.prisma.evaluation.update({
      where: { id },
      data: {
        ...(dto.matiereId ? { matiereId: dto.matiereId } : {}),
        ...(dto.classeId ? { classeId: dto.classeId } : {}),
        ...(dto.professeurId ? { professeurId: dto.professeurId } : {}),
        ...(dto.titre !== undefined ? { titre: dto.titre } : {}),
        ...(dto.type !== undefined ? { type: dto.type as TypeEvaluation } : {}),
        ...(dto.coefficient !== undefined
          ? { coefficient: dto.coefficient }
          : {}),
        ...(dto.periode !== undefined ? { periode: dto.periode as Periode } : {}),
        ...(dto.numeroPeriode !== undefined
          ? { numeroPeriode: dto.numeroPeriode }
          : {}),
        ...(dto.dateEvaluation !== undefined
          ? { dateEvaluation: new Date(dto.dateEvaluation) }
          : {}),
      },
      include: EVALUATION_INCLUDE,
    });
  }

  async remove(id: string, user: JwtPayload) {
    this.assertWriteRole(user);
    await this.findOne(id, user);
    return this.prisma.evaluation.delete({ where: { id } });
  }
}
