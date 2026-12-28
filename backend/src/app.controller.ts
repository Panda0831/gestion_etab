import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';

@ApiTags('Système')
@ApiBearerAuth()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({
    summary: 'Message de l’API',
    description:
      'Route protégée par JWT (401 sans token). Pour vérifier la disponibilité publique, utiliser /api.',
  })
  getHello(): string {
    return this.appService.getHello();
  }
}
