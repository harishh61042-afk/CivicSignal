import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { InitialSchema1764400000000 } from './migrations/InitialSchema';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health/health.controller';
import { ComplaintsModule } from './complaints/complaints.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AdminModule } from './admin/admin.module';
import { PrivacyModule } from './privacy/privacy.module';
import { SlaSchema1764500000000 } from './migrations/SlaSchema1764500000000';
import { SlaModule } from './sla/sla.module';
import { CivicSignalFeatures1764510000000 } from './migrations/CivicSignalFeatures1764510000000';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 150 }]),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.getOrThrow<string>('DATABASE_URL'),
        ssl: config.get<string>('DATABASE_SSL') === 'true' ? { rejectUnauthorized: true } : false,
        migrations: [InitialSchema1764400000000,SlaSchema1764500000000,CivicSignalFeatures1764510000000],
        migrationsRun: true,
        logging: config.get<string>('DB_LOGGING') === 'true',
        retryAttempts: 12,
        retryDelay: 3000,
        extra: { max: 12, idleTimeoutMillis: 30000 },
      }),
    }),
    AuthModule,
    ComplaintsModule,
    NotificationsModule,
    AnalyticsModule,
    AdminModule,
    PrivacyModule,
    SlaModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
