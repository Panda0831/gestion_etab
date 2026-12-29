import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { buildThrottlerModuleOptions } from './common/security/security-config';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingModule } from './common/logging/logging.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

import { PrismaModule } from './prisma/prisma.module';
import { PkgUtilisateursModule } from './modules/pkg_utilisateurs/pkg-utilisateurs.module';
import { PkgStructureScolaireModule } from './modules/pkg_structure_scolaire/pkg-structure-scolaire.module';
import { PkgPedagogieModule } from './modules/pkg_pedagogie/pkg-pedagogie.module';
import { PkgCommunicationModule } from './modules/pkg_communication/pkg-communication.module';
import { PkgActivitesModule } from './modules/pkg_clubs_evenements/pkg-clubs-evenements.module';
import { PkgPaiementModule } from './modules/pkg_paiement/pkg-paiement.module';
import { PkgPersistenceModule } from './modules/pkg_persistence/pkg-persistence.module';
import { PkgIntegrationExterneModule } from './modules/pkg_integration_externe/pkg-integration-externe.module';
import { PkgAuthModule } from './modules/pkg_auth/pkg-auth.module';
import { PkgDashboardModule } from './modules/pkg_dashboard/pkg-dashboard.module';
import { JwtAuthGuard } from './modules/pkg_auth/guards/jwt-auth.guard';
import { RolesGuard } from './modules/pkg_auth/guards/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    LoggingModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        buildThrottlerModuleOptions({
          THROTTLE_TTL_MS: config.get<string>('THROTTLE_TTL_MS'),
          THROTTLE_LIMIT: config.get<string>('THROTTLE_LIMIT'),
        }),
    }),
    PrismaModule,
    PkgAuthModule,
    PkgDashboardModule,
    PkgUtilisateursModule,
    PkgStructureScolaireModule,
    PkgPedagogieModule,
    PkgCommunicationModule,
    PkgActivitesModule,
    PkgPaiementModule,
    PkgPersistenceModule,
    PkgIntegrationExterneModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalHttpExceptionFilter,
    },
  ],
})
export class AppModule {}
