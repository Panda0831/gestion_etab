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
import { ServiceMinIoS3Service } from './service_min-io_s3.service';
import { CreateServiceMinIoS3Dto } from './dto/create-service_min-io_s3.dto';
import { UpdateServiceMinIoS3Dto } from './dto/update-service_min-io_s3.dto';
import { ApiSecurise } from '../../../common/swagger/swagger-decorators';

const REPONSE_TEXTE = (valeur: string) => ({
  description: 'Réponse textuelle du service',
  content: { 'application/json': { example: valeur, type: 'string' } },
});

@ApiTags('Stockage S3 (MinIO)')
@ApiSecurise()
@Controller('service-min-io-s3')
export class ServiceMinIoS3Controller {
  constructor(private readonly serviceMinIoS3Service: ServiceMinIoS3Service) {}

  @Post()
  @ApiOperation({ summary: 'Créer une ressource serviceMinIoS3' })
  @ApiCreatedResponse(REPONSE_TEXTE('This action adds a new serviceMinIoS3'))
  create(@Body() createDto: CreateServiceMinIoS3Dto) {
    return this.serviceMinIoS3Service.create(createDto);
  }

  @Get()
  @ApiOperation({ summary: 'Lister les ressources serviceMinIoS3' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns all serviceMinIoS3'))
  findAll() {
    return this.serviceMinIoS3Service.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulter une ressource serviceMinIoS3 (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action returns a #1 serviceMinIoS3'))
  findOne(@Param('id') id: string) {
    return this.serviceMinIoS3Service.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une ressource serviceMinIoS3 (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action updates a #1 serviceMinIoS3'))
  update(@Param('id') id: string, @Body() updateDto: UpdateServiceMinIoS3Dto) {
    return this.serviceMinIoS3Service.update(+id, updateDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprimer une ressource serviceMinIoS3 (identifiant numérique)' })
  @ApiParam({ name: 'id', type: Number, example: 1, description: 'Identifiant numérique' })
  @ApiOkResponse(REPONSE_TEXTE('This action removes a #1 serviceMinIoS3'))
  remove(@Param('id') id: string) {
    return this.serviceMinIoS3Service.remove(+id);
  }
}
