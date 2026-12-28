import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RoleUtilisateur, StatutPaiement } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { CreateTransactionFinanciereDto } from './dto/create-transaction-financiere.dto';
import { UpdateTransactionFinanciereDto } from './dto/update-transaction-financiere.dto';
import { TransactionFinanciereService } from './transaction-financiere.service';
import { TransactionReponseDto } from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Transactions financières')
@Controller('transaction-financiere')
@ApiSecurise()
export class TransactionFinanciereController {
  constructor(
    private readonly transactionFinanciereService: TransactionFinanciereService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Enregistrer un paiement en attente',
    description:
      'Crée une transaction au statut `EN_ATTENTE` (montant strictement positif, année scolaire au format `AAAA-AAAA`).',
  })
  @ApiCreeObjet(TransactionReponseDto, 'Transaction créée avec le statut EN_ATTENTE')
  @ApiErreursCrud()
  create(
    @Body() dto: CreateTransactionFinanciereDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.transactionFinanciereService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les paiements de l’établissement' })
  @ApiQuery({
    name: 'statut',
    required: false,
    enum: StatutPaiement,
    example: StatutPaiement.EN_ATTENTE,
  })
  @ApiListeDe(TransactionReponseDto)
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('statut') statut?: StatutPaiement,
  ) {
    return this.transactionFinanciereService.findAll(user, statut);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une transaction' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(TransactionReponseDto)
  @ApiErreursCrud({ notFound: 'Transaction introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.findOne(id, user);
  }

  @Post(':id/valider')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.COMPTABLE)
  @ApiOperation({
    summary: 'Valider un paiement en attente',
    description: 'Passe le statut à `PAYE`, enregistre la date de validation et le valideur.',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(TransactionReponseDto, 'Paiement validé')
  @ApiErreursCrud({ notFound: 'Transaction introuvable' })
  valider(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.valider(id, user);
  }

  @Post(':id/annuler')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.COMPTABLE)
  @ApiOperation({
    summary: 'Annuler un paiement en attente',
    description: 'Passe le statut à `ANNULE` (réservé à `DIRECTEUR` et `COMPTABLE`).',
  })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(TransactionReponseDto, 'Paiement annulé')
  @ApiErreursCrud({ notFound: 'Transaction introuvable' })
  annuler(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.annuler(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier un paiement en attente' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(TransactionReponseDto)
  @ApiErreursCrud({ notFound: 'Transaction introuvable' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTransactionFinanciereDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.transactionFinanciereService.update(id, dto, user);
  }

  @Delete(':id')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.COMPTABLE)
  @ApiOperation({ summary: 'Supprimer un paiement en attente' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(TransactionReponseDto)
  @ApiErreursCrud({ notFound: 'Transaction introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.remove(id, user);
  }
}
