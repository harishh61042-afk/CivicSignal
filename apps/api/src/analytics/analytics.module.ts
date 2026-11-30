import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { PublicAnalyticsController } from './public-analytics.controller';
import { PublicAnalyticsService } from './public-analytics.service';

@Module({ imports:[AuthModule],controllers:[AnalyticsController,PublicAnalyticsController],providers:[AnalyticsService,PublicAnalyticsService] })
export class AnalyticsModule {}
