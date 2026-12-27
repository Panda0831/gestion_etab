import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StatutPaiement } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateTransactionFinanciereDto } from './dto/create-transaction-financiere.dto';
import { UpdateTransactionFinanciereDto } from './dto/update-transaction-financiere.dto';

const include = {
  eleve: {
    select: {
      id: true,
      matricule: true,
      utilisateur: { select: { id: true, nom: true, prenom: true } },
    },
  },
  valideur: { select: { id: true, nom: true, prenom: true } },
};

@Injectable()
export class TransactionFinanciereService {
  constructor(private readonly prisma: PrismaService) {}

  private scope(user: JwtPayload) {
    return {
      eleve: { utilisateur: { etablissementId: user.etablissementId } },
    };
  }

  /** Enregistre un paiement en attente pour un élève de l'établissement. */
  async create(dto: CreateTransactionFinanciereDto, user: JwtPayload) {
    const montant = Number(dto.montant);
    if (!Number.isFinite(montant) || montant <= 0) {
      throw new BadRequestException('Le montant doit être strictement positif');
    }
    const eleve = await this.prisma.eleve.findFirst({
      where: {
        id: dto.eleveId,
        utilisateur: { etablissementId: user.etablissementId },
      },
      select: { id: true },
    });
    if (!eleve) {
      throw new BadRequestException('L’élève doit appartenir à l’établissement');
    }

    return this.prisma.transactionFinanciere.create({
      data: {
        eleveId: eleve.id,
        type: dto.type,
        montant,
        mode: dto.mode,
        referenceTransaction: dto.referenceTransaction?.trim() || null,
        anneeScolaireReinscription: dto.anneeScolaireReinscription || null,
        statut: StatutPaiement.EN_ATTENTE,
      },
      include,
    });
  }

  findAll(user: JwtPayload, statut?: StatutPaiement) {
    return this.prisma.transactionFinanciere.findMany({
      where: {
        ...this.scope(user),
        ...(statut ? { statut } : {}),
      },
      include,
      orderBy: { datePaiement: 'desc' },
    });
  }

  async findOne(id: string, user: JwtPayload) {
    const item = await this.prisma.transactionFinanciere.findFirst({
      where: { id, ...this.scope(user) },
      include,
    });
    if (!item) {
      throw new NotFoundException(
        `Transaction financière avec ID ${id} non trouvée`,
      );
    }
    return item;
  }

  /** Valide un paiement en attente (comptable / direction). */
  async valider(id: string, user: JwtPayload) {
    const existant = await this.findOne(id, user);
    if (existant.statut !== StatutPaiement.EN_ATTENTE) {
      throw new BadRequestException(
        'Seul un paiement en attente peut être validé',
      );
    }
    if (Number(existant.montant) <= 0) {
      throw new BadRequestException(
        'Le montant du paiement doit être strictement positif',
      );
    }
    const maintenant = new Date();
    return this.prisma.transactionFinanciere.update({
      where: { id },
      data: {
        statut: StatutPaiement.PAYE,
        dateValidation: maintenant,
        datePaiement: existant.datePaiement ?? maintenant,
        validePar: user.sub,
      },
      include,
    });
  }

  /** Annule un paiement en attente (comptable / direction). */
  async annuler(id: string, user: JwtPayload) {
    const existant = await this.findOne(id, user);
    if (existant.statut !== StatutPaiement.EN_ATTENTE) {
      throw new BadRequestException(
        'Seul un paiement en attente peut être annulé',
      );
    }
    return this.prisma.transactionFinanciere.update({
      where: { id },
      data: {
        statut: StatutPaiement.ANNULE,
        dateValidation: new Date(),
        validePar: user.sub,
      },
      include,
    });
  }

  async update(
    id: string,
    dto: UpdateTransactionFinanciereDto,
    user: JwtPayload,
  ) {
    const existant = await this.findOne(id, user);
    if (existant.statut !== StatutPaiement.EN_ATTENTE) {
      throw new BadRequestException(
        'Seul un paiement en attente peut être modifié',
      );
    }
    if (dto.montant !== undefined && Number(dto.montant) <= 0) {
      throw new BadRequestException('Le montant doit être strictement positif');
    }
    return this.prisma.transactionFinanciere.update({
      where: { id },
      data: {
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.montant !== undefined ? { montant: Number(dto.montant) } : {}),
        ...(dto.mode !== undefined ? { mode: dto.mode } : {}),
        ...(dto.referenceTransaction !== undefined
          ? { referenceTransaction: dto.referenceTransaction?.trim() || null }
          : {}),
        ...(dto.anneeScolaireReinscription !== undefined
          ? {
              anneeScolaireReinscription:
                dto.anneeScolaireReinscription || null,
            }
          : {}),
      },
      include,
    });
  }

  async remove(id: string, user: JwtPayload) {
    const existant = await this.findOne(id, user);
    if (existant.statut !== StatutPaiement.EN_ATTENTE) {
      throw new BadRequestException(
        'Seul un paiement en attente peut être supprimé',
      );
    }
    return this.prisma.transactionFinanciere.delete({ where: { id } });
  }
}
