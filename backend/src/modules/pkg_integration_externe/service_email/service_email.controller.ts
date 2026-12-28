import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ServiceEmailService } from './service_email.service';
import { CreateServiceEmailDto } from './dto/create-service_email.dto';
import { UpdateServiceEmailDto } from './dto/update-service_email.dto';
import { ApiSecurise } from '../../../common/swagger/swagger-decorators';

const REPONSE_TEXTE = (valeur: string) => ({
  description: 'Réponse textuelle du service',
  content: { 'application/json': { example: valeur, type: 'string' } },
});

@ApiTags('Email')
@ApiSecurise()
@Controller('service-email')
export class ServiceEmailController {
  constructor(private readonly serviceEmailService: ServiceEmailService) {}

  @Post()
  @ApiOperation({ summary: 'Créer une ressource serviceEmail' })
  @ApiCreatedResponse(REPONSE_TEXTE('This action adds a new serviceEmail'))
  create(@Body() createDto: CreateServiceEmailDto) {
    return this.serviceEmailService.create(createDto);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les ressources serviceEmail' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns all serviceEmail'))
  findAll() {
    return this.serviceEmailService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une ressource serviceEmail (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns a #1 serviceEmail'))
  findOne(@Param('id') id: string) {
    return this.serviceEmailService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une ressource serviceEmail (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action updates a #1 serviceEmail'))
  update(@Param('id') id: string, @Body() updateDto: UpdateServiceEmailDto) {
    return this.serviceEmailService.update(+id, updateDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une ressource serviceEmail (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action removes a #1 serviceEmail'))
  remove(@Param('id') id: string) {
    return this.serviceEmailService.remove(+id);
  }
}
