import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AccessTokenGuard, Roles, RolesGuard } from '../common';
import { AnalyticsFilterDto, HotspotFilterDto, RoutePlanDto } from './analytics.dto';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@Controller('analytics')
@UseGuards(AccessTokenGuard,RolesGuard)
@Roles('administrator')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview') overview(@Query() filters: AnalyticsFilterDto) { return this.analytics.overview(filters); }

  @Get('hotspots') hotspots(@Query() filters: HotspotFilterDto) { return this.analytics.hotspots(filters); }

  @Get('route-plan') routePlan(@Query() filters: RoutePlanDto) { return this.analytics.routePlan(filters); }

  @Get('predictive-maintenance') predictiveMaintenance() { return this.analytics.predictiveMaintenance(); }

  @Get('export.csv')
  async export(@Query() filters: AnalyticsFilterDto,@Res() response: Response) {
    const csv = await this.analytics.csv(filters);
    response.setHeader('Content-Type','text/csv; charset=utf-8');
    response.setHeader('Content-Disposition','attachment; filename="civicsignal-report.csv"');
    response.setHeader('Cache-Control','no-store');
    response.send(`\uFEFF${csv}`);
  }
}
