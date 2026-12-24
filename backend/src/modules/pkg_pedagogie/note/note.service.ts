import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { BulkNotesDto } from './dto/bulk-notes.dto';
import { CreateNoteDto } from './dto/create-note.dto';
import { UpdateNoteDto } from './dto/update-note.dto';

const NOTE_INCLUDE = {
  evaluation: {
    select: {
      id: true,
      titre: true,
      type: true,
      coefficient: true,
      periode: true,
      numeroPeriode: true,
      classeId: true,
      matiereId: true,
      matiere: { select: { id: true, nom: true, coefficient: true } },
    },
  },
  eleve: {
    select: {
      id: true,
      classeId: true,
      matricule: true,
      utilisateur: {
        select: { id: true, nom: true, prenom: true, email: true },
      },
    },
  },
  auteurSaisie: { select: { id: true, nom: true, prenom: true } },
} satisfies Prisma.NoteInclude;

export interface NoteFilters {
  evaluationId?: string;
  eleveId?: string;
}

@Injectable()
export class NoteService {
  constructor(private readonly prisma: PrismaService) {}

  private assertWriteRole(user: JwtPayload) {
    if (
      user.role !== RoleUtilisateur.PROFESSEUR &&
      user.role !== RoleUtilisateur.DIRECTEUR
    ) {
      throw new ForbiddenException(
        'Seul un professeur ou le directeur peut saisir des notes',
      );
    }
  }

  private scope(user: JwtPayload): Prisma.NoteWhereInput {
    return {
      evaluation: {
        classe: { niveau: { etablissementId: user.etablissementId } },
        ...(user.role === RoleUtilisateur.PROFESSEUR
          ? { professeurId: user.sub }
          : {}),
      },
      ...(user.role === RoleUtilisateur.ELEVE
        ? { eleve: { utilisateurId: user.sub } }
        : {}),
      ...(user.role === RoleUtilisateur.PARENT
        ? { eleve: { parent: { utilisateurId: user.sub } } }
        : {}),
    };
  }

  private async assertEvaluation(evaluationId: string, user: JwtPayload) {
    const evaluation = await this.prisma.evaluation.findFirst({
      where: {
        id: evaluationId,
        classe: { niveau: { etablissementId: user.etablissementId } },
      },
      include: { classe: { select: { id: true, nom: true } } },
    });
    if (!evaluation) {
      throw new NotFoundException(
        `Évaluation ${evaluationId} introuvable dans cet établissement`,
      );
    }
    if (
      user.role === RoleUtilisateur.PROFESSEUR &&
      evaluation.professeurId !== user.sub
    ) {
      throw new ForbiddenException(
        'Vous ne pouvez saisir des notes que pour vos propres évaluations',
      );
    }
    return evaluation;
  }

  private async assertEleves(
    eleveIds: string[],
    classeId: string,
    user: JwtPayload,
  ) {
    const uniqueIds = [...new Set(eleveIds)];
    const eleves = await this.prisma.eleve.findMany({
      where: {
        id: { in: uniqueIds },
        classeId,
        utilisateur: { etablissementId: user.etablissementId },
      },
      select: { id: true },
    });
    if (eleves.length !== uniqueIds.length) {
      throw new BadRequestException(
        'Certains élèves n’appartiennent pas à la classe de cette évaluation',
      );
    }
  }

  async create(dto: CreateNoteDto, user: JwtPayload) {
    this.assertWriteRole(user);
    const evaluation = await this.assertEvaluation(dto.evaluationId, user);
    await this.assertEleves([dto.eleveId], evaluation.classeId, user);

    const existing = await this.prisma.note.findUnique({
      where: {
        evaluationId_eleveId: {
          evaluationId: dto.evaluationId,
          eleveId: dto.eleveId,
        },
      },
    });
    if (existing) {
      throw new ConflictException(
        'Une note existe déjà pour cet élève et cette évaluation',
      );
    }

    return this.prisma.note.create({
      data: {
        evaluationId: dto.evaluationId,
        eleveId: dto.eleveId,
        valeur: dto.valeur,
        appreciation: dto.appreciation,
        saisiePar: user.sub,
      },
      include: NOTE_INCLUDE,
    });
  }

  async bulk(dto: BulkNotesDto, user: JwtPayload) {
    this.assertWriteRole(user);
    const evaluation = await this.assertEvaluation(dto.evaluationId, user);

    const eleveIds = dto.notes.map((note) => note.eleveId);
    if (new Set(eleveIds).size !== eleveIds.length) {
      throw new BadRequestException(
        'Un même élève ne peut pas apparaître plusieurs fois dans la saisie',
      );
    }
    await this.assertEleves(eleveIds, evaluation.classeId, user);

    const operations = dto.notes.map((note) =>
      this.prisma.note.upsert({
        where: {
          evaluationId_eleveId: {
            evaluationId: dto.evaluationId,
            eleveId: note.eleveId,
          },
        },
        create: {
          evaluationId: dto.evaluationId,
          eleveId: note.eleveId,
          valeur: note.valeur,
          appreciation: note.appreciation,
          saisiePar: user.sub,
        },
        update: {
          valeur: note.valeur,
          appreciation: note.appreciation ?? null,
          saisiePar: user.sub,
        },
        include: NOTE_INCLUDE,
      }),
    );

    const notes = await this.prisma.$transaction(operations);
    return { count: notes.length, notes };
  }

  findAll(user: JwtPayload, filters: NoteFilters = {}) {
    return this.prisma.note.findMany({
      where: {
        ...this.scope(user),
        ...(filters.evaluationId
          ? { evaluationId: filters.evaluationId }
          : {}),
        ...(filters.eleveId ? { eleveId: filters.eleveId } : {}),
      },
      include: NOTE_INCLUDE,
      orderBy: { dateSaisie: 'desc' },
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.note.findFirst({
      where: { id, ...this.scope(user) },
      include: NOTE_INCLUDE,
    });
    if (!item) {
      throw new NotFoundException(`Note avec ID ${id} non trouvée`);
    }
    return item;
  }

  async update(id: string, dto: UpdateNoteDto, user: JwtPayload) {
    this.assertWriteRole(user);
    const existing = await this.findOne(id, user);
    await this.assertEvaluation(existing.evaluationId, user);

    if (dto.eleveId || dto.evaluationId) {
      const evaluationId = dto.evaluationId ?? existing.evaluationId;
      const evaluation = await this.assertEvaluation(evaluationId, user);
      await this.assertEleves(
        [dto.eleveId ?? existing.eleveId],
        evaluation.classeId,
        user,
      );
    }

    return this.prisma.note.update({
      where: { id },
      data: {
        ...(dto.evaluationId ? { evaluationId: dto.evaluationId } : {}),
        ...(dto.eleveId ? { eleveId: dto.eleveId } : {}),
        ...(dto.valeur !== undefined ? { valeur: dto.valeur } : {}),
        ...(dto.appreciation !== undefined
          ? { appreciation: dto.appreciation }
          : {}),
        saisiePar: user.sub,
      },
      include: NOTE_INCLUDE,
    });
  }

  async remove(id: string, user: JwtPayload) {
    this.assertWriteRole(user);
    const existing = await this.findOne(id, user);
    await this.assertEvaluation(existing.evaluationId, user);
    return this.prisma.note.delete({ where: { id } });
  }
}
