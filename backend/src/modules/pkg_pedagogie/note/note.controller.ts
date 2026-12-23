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
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { BulkNotesDto } from './dto/bulk-notes.dto';
import { CreateNoteDto } from './dto/create-note.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { NoteService } from './note.service';

@ApiTags('Notes')
@Controller('note')
export class NoteController {
  constructor(private readonly noteService: NoteService) {}

  @Post('bulk')
  @ApiOperation({ summary: 'Enregistrer les notes d’une évaluation par lot' })
  bulk(
    @Body() bulkNotesDto: BulkNotesDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.noteService.bulk(bulkNotesDto, user);
  }

  @Post()
  @ApiOperation({ summary: 'Saisir une note pour un élève' })
  create(
    @Body() createNoteDto: CreateNoteDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.noteService.create(createNoteDto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les notes de l’établissement' })
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('evaluationId') evaluationId?: string,
    @Query('eleveId') eleveId?: string,
  ) {
    return this.noteService.findAll(user, { evaluationId, eleveId });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une note' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.noteService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une note' })
  update(
    @Param('id') id: string,
    @Body() updateNoteDto: UpdateNoteDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.noteService.update(id, updateNoteDto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une note' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.noteService.remove(id, user);
  }
}
