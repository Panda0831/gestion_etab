import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { setupSwagger } from './swagger.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableCors();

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
