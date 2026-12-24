import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../pkg_auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateDiscussionMembreDto } from './dto/create-discussion-membre.dto';
import { DiscussionMembreService } from './discussion-membre.service';

@ApiTags('Membres de discussion')
@Controller('discussion-membre')
export class DiscussionMembreController {
  constructor(
    private readonly discussionMembreService: DiscussionMembreService,
  ) {}

  @Get('discussion/:discussionId')
  @ApiOperation({ summary: 'Lister les membres d’une discussion' })
  findByDiscussion(
    @Param('discussionId') discussionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.discussionMembreService.findByDiscussion(discussionId, user);
  }

  @Post('discussion/:discussionId')
  @ApiOperation({ summary: 'Ajouter un membre à une discussion' })
  add(
    @Param('discussionId') discussionId: string,
    @Body() dto: CreateDiscussionMembreDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.discussionMembreService.add(
      discussionId,
      dto.utilisateurId,
      user,
    );
  }

  @Delete('discussion/:discussionId/:utilisateurId')
  @ApiOperation({ summary: 'Retirer un membre ou quitter une discussion' })
  remove(
    @Param('discussionId') discussionId: string,
    @Param('utilisateurId') utilisateurId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.discussionMembreService.remove(
      discussionId,
      utilisateurId,
      user,
    );
  }
}
