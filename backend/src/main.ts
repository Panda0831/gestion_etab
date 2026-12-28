import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupSwagger } from './swagger.config';
import { buildValidationPipe } from './common/validation/validation-messages';
import { configureSecuriteHttp } from './common/security/security-config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  configureSecuriteHttp(app);
  app.useGlobalPipes(buildValidationPipe());

  setupSwagger(app);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  console.log(`Serveur en cours d'exécution sur http://localhost:${port}`);
  console.log(
    `Documentation Swagger disponible sur http://localhost:${port}/api`,
  );
}

bootstrap().catch((error: unknown) => {
  console.error("Échec du démarrage de l'application :", error);
  process.exit(1);
});
