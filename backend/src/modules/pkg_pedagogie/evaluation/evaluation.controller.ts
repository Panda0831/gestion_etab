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
import { Periode } from '@prisma/client';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateEvaluationDto } from './dto/create-evaluation.dto';
import { UpdateEvaluationDto } from './dto/update-evaluation.dto';
import { EvaluationService } from './evaluation.service';
import { EvaluationReponseDto } from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Évaluations')
@Controller('evaluation')
@ApiSecurise()
export class EvaluationController {
  constructor(private readonly evaluationService: EvaluationService) {}

  @Post()
  @ApiOperation({ summary: 'Créer une évaluation (devoir, examen, contrôle…)' })
  @ApiCreeObjet(EvaluationReponseDto, 'Évaluation créée')
  @ApiErreursCrud()
  create(
    @Body() createEvaluationDto: CreateEvaluationDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.evaluationService.create(createEvaluationDto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les évaluations de l’établissement' })
  @ApiQuery({
    name: 'classeId',
    required: false,
    format: 'uuid',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiQuery({
    name: 'matiereId',
    required: false,
    format: 'uuid',
    example: 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d',
  })
  @ApiQuery({
    name: 'professeurId',
    required: false,
    format: 'uuid',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiQuery({
    name: 'periode',
    required: false,
    enum: Periode,
    example: Periode.TRIMESTRE,
  })
  @ApiQuery({ name: 'numeroPeriode', required: false, type: Number, example: 1 })
  @ApiListeDe(EvaluationReponseDto)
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
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(EvaluationReponseDto)
  @ApiErreursCrud({ notFound: 'Évaluation introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.evaluationService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une évaluation' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(EvaluationReponseDto)
  @ApiErreursCrud({ notFound: 'Évaluation introuvable' })
  update(
    @Param('id') id: string,
    @Body() updateEvaluationDto: UpdateEvaluationDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.evaluationService.update(id, updateEvaluationDto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une évaluation et ses notes' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(EvaluationReponseDto)
  @ApiErreursCrud({ notFound: 'Évaluation introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.evaluationService.remove(id, user);
  }
}
