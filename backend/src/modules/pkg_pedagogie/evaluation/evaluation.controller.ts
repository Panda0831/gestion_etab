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
import { Periode } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateEvaluationDto } from './dto/create-evaluation.dto';
import { UpdateEvaluationDto } from './dto/update-evaluation.dto';
import { EvaluationService } from './evaluation.service';

@ApiTags('Évaluations')
@Controller('evaluation')
export class EvaluationController {
  constructor(private readonly evaluationService: EvaluationService) {}

  @Post()
  @ApiOperation({ summary: 'Créer une évaluation (devoir, examen, contrôle…)' })
  create(
    @Body() createEvaluationDto: CreateEvaluationDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.evaluationService.create(createEvaluationDto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les évaluations de l’établissement' })
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('classeId') classeId?: string,
    @Query('matiereId') matiereId?: string,
    @Query('professeurId') professeurId?: string,
    @Query('periode') periode?: Periode,
    @Query('numeroPeriode') numeroPeriode?: string,
  ) {
    return this.evaluationService.findAll(user, {
      classeId,
      matiereId,
      professeurId,
      periode,
      numeroPeriode:
        numeroPeriode && Number.isInteger(Number(numeroPeriode))
          ? Number(numeroPeriode)
          : undefined,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une évaluation et ses notes' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.evaluationService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une évaluation' })
  update(
    @Param('id') id: string,
    @Body() updateEvaluationDto: UpdateEvaluationDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.evaluationService.update(id, updateEvaluationDto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une évaluation et ses notes' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.evaluationService.remove(id, user);
  }
}
