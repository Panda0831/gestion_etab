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
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleUtilisateur, StatutPaiement } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { Roles } from '../../pkg_auth/decorators/roles.decorator';
import { CreateTransactionFinanciereDto } from './dto/create-transaction-financiere.dto';
import { UpdateTransactionFinanciereDto } from './dto/update-transaction-financiere.dto';
import { TransactionFinanciereService } from './transaction-financiere.service';

@ApiTags('Transactions financières')
@Controller('transaction-financiere')
export class TransactionFinanciereController {
  constructor(
    private readonly transactionFinanciereService: TransactionFinanciereService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Enregistrer un paiement en attente' })
  create(
    @Body() dto: CreateTransactionFinanciereDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.transactionFinanciereService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les paiements de l’établissement' })
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('statut') statut?: StatutPaiement,
  ) {
    return this.transactionFinanciereService.findAll(user, statut);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une transaction' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.findOne(id, user);
  }

  @Post(':id/valider')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.COMPTABLE)
  @ApiOperation({ summary: 'Valider un paiement en attente' })
  valider(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.valider(id, user);
  }

  @Post(':id/annuler')
  @Roles(RoleUtilisateur.DIRECTEUR, RoleUtilisateur.COMPTABLE)
  @ApiOperation({ summary: 'Annuler un paiement en attente' })
  annuler(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.annuler(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier un paiement en attente' })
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
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.transactionFinanciereService.remove(id, user);
  }
}
