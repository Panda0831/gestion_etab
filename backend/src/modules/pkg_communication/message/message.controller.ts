import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateMessageAvecFichierDto } from './dto/create-message-avec-fichier.dto';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';
import { MessageService, TAILLE_MAX_PIECE_JOINTE } from './message.service';

@ApiTags('Messages')
@Controller('message')
export class MessageController {
  constructor(private readonly messageService: MessageService) {}

  @Post()
  @ApiOperation({ summary: 'Envoyer un message dans une discussion accessible' })
  create(@Body() dto: CreateMessageDto, @CurrentUser() user: JwtPayload) {
    return this.messageService.create(dto, user);
  }

  @Post('avec-fichier')
  @ApiOperation({ summary: 'Envoyer un message avec une pièce jointe (10 Mo max)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['discussionId', 'fichier'],
      properties: {
        discussionId: { type: 'string', format: 'uuid' },
        contenu: { type: 'string' },
        fichier: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('fichier', {
      limits: { fileSize: TAILLE_MAX_PIECE_JOINTE, files: 1 },
    }),
  )
  createWithFile(
    @Body() dto: CreateMessageAvecFichierDto,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.messageService.createWithFile(dto, file, user);
  }

  @Get()
  @ApiOperation({ summary: 'Derniers messages des discussions accessibles' })
  findAll(@CurrentUser() user: JwtPayload) {
    return this.messageService.findAll(user);
  }

  @Get('discussion/:discussionId')
  @ApiOperation({ summary: 'Lister les messages d’une discussion' })
  findByDiscussion(
    @Param('discussionId') discussionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.messageService.findByDiscussion(discussionId, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter un message' })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.messageService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier son message' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMessageDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.messageService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer son message' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.messageService.remove(id, user);
  }
}
