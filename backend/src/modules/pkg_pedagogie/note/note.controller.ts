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
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { BulkNotesDto } from './dto/bulk-notes.dto';
import { CreateNoteDto } from './dto/create-note.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { NoteService } from './note.service';
import {
  NoteReponseDto,
  SaisieLotNotesReponseDto,
} from '../../../common/swagger/response-schemas';
import {
  ApiCreeObjet,
  ApiErreursCrud,
  ApiListeDe,
  ApiReponseObjet,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

@ApiTags('Notes')
@Controller('note')
@ApiSecurise()
export class NoteController {
  constructor(private readonly noteService: NoteService) {}

  @Post('bulk')
  @ApiOperation({
    summary: 'Enregistrer les notes d’une évaluation par lot',
    description:
      'Upsert transactionnel par couple (évaluation, élève). Un élève ne peut apparaître qu’une seule fois dans le lot.',
  })
  @ApiCreeObjet(SaisieLotNotesReponseDto, 'Notes enregistrées en lot')
  @ApiErreursCrud({ conflict: undefined })
  bulk(
    @Body() bulkNotesDto: BulkNotesDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.noteService.bulk(bulkNotesDto, user);
  }

  @Post()
  @ApiOperation({
    summary: 'Saisir une note pour un élève',
    description: 'Rôles autorisés à la saisie : enseignant de l’évaluation ou administration.',
  })
  @ApiCreeObjet(NoteReponseDto, 'Note enregistrée')
  @ApiErreursCrud()
  create(
    @Body() createNoteDto: CreateNoteDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.noteService.create(createNoteDto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les notes de l’établissement' })
  @ApiQuery({
    name: 'evaluationId',
    required: false,
    format: 'uuid',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  @ApiQuery({
    name: 'eleveId',
    required: false,
    format: 'uuid',
    example: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  })
  @ApiListeDe(NoteReponseDto)
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('evaluationId') evaluationId?: string,
    @Query('eleveId') eleveId?: string,
  ) {
    return this.noteService.findAll(user, { evaluationId, eleveId });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une note' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(NoteReponseDto)
  @ApiErreursCrud({ notFound: 'Note introuvable' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.noteService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une note' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(NoteReponseDto)
  @ApiErreursCrud({ notFound: 'Note introuvable' })
  update(
    @Param('id') id: string,
    @Body() updateNoteDto: UpdateNoteDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.noteService.update(id, updateNoteDto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une note' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiReponseObjet(NoteReponseDto)
  @ApiErreursCrud({ notFound: 'Note introuvable' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.noteService.remove(id, user);
  }
}
