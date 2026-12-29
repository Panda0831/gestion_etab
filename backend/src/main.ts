import { Logger as NestLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { setupSwagger } from './swagger.config';
import { buildValidationPipe } from './common/validation/validation-messages';
import { configureSecuriteHttp } from './common/security/security-config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  configureSecuriteHttp(app);
  app.useGlobalPipes(buildValidationPipe());

  setupSwagger(app);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  const logger = new NestLogger('Bootstrap');
  logger.log(`Serveur en cours d'exécution sur http://localhost:${port}`);
  logger.log(
    `Documentation Swagger disponible sur http://localhost:${port}/api`,
  );
}

bootstrap().catch((error: unknown) => {
  console.error("Échec du démarrage de l'application :", error);
  process.exit(1);
});
