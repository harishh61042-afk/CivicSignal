import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PublicAnalyticsService } from './public-analytics.service';

@ApiTags('public analytics')
@Controller('analytics')
export class PublicAnalyticsController {
  constructor(private readonly analytics: PublicAnalyticsService) {}

  @Get('public-transparency')
  @ApiOperation({ summary: 'Privacy-protected aggregate statistics for the public dashboard' })
  overview(@Query('from') from?: string, @Query('to') to?: string) {
    if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new BadRequestException('Use YYYY-MM-DD for the start date.');
    if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new BadRequestException('Use YYYY-MM-DD for the end date.');
    return this.analytics.overview(from, to);
  }
}
