import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { buildPinoLoggerParams } from './logging.config';
import { RequestContextMiddleware } from './request-context.middleware';

/**
 * Journalisation structurée JSON (`nestjs-pino` / `pino-http`) et corrélation des requêtes.
 *
 * `LoggerModule` est global : `PinoLogger` et `Logger` (`nestjs-pino`) sont injectables partout.
 * `pino-http` est enregistré en premier (module importé), puis `RequestContextMiddleware`
 * expose l'identifiant via `AsyncLocalStorage` (`getRequestId()`).
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        buildPinoLoggerParams({
          LOG_LEVEL: config.get<string>('LOG_LEVEL'),
          NODE_ENV: config.get<string>('NODE_ENV'),
        }),
    }),
  ],
})
export class LoggingModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestContextMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
