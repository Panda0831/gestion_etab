import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';
import { MessageService } from './message.service';

@ApiTags('Messages')
@Controller('message')
export class MessageController {
  constructor(private readonly messageService: MessageService) {}

  @Post()
  @ApiOperation({ summary: 'Envoyer un message dans une discussion accessible' })
  create(@Body() dto: CreateMessageDto, @CurrentUser() user: JwtPayload) {
    return this.messageService.create(dto, user);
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
