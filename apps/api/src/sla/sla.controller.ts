import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard, CurrentUser, Roles, RolesGuard, SessionUser } from '../common';
import { ExtendDeadlineDto, UpdateSlaPolicyDto } from './sla.dto';
import { SlaService } from './sla.service';

@ApiTags('service levels')
@Controller('admin/sla')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('administrator')
export class SlaController {
  constructor(private readonly sla: SlaService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Open deadlines, SLA counts and escalation history' })
  overview() { return this.sla.overview(); }

  @Get('policies')
  policies() { return this.sla.policies(); }

  @Patch('policies/:priority')
  updatePolicy(@CurrentUser() user: SessionUser, @Param('priority') priority: string, @Body() dto: UpdateSlaPolicyDto) {
    if (!['critical','high','medium','low'].includes(priority)) throw new BadRequestException('Choose a supported priority level.');
    return this.sla.updatePolicy(user,priority as 'critical'|'high'|'medium'|'low',dto);
  }

  @Post('complaints/:id/extend')
  extend(@CurrentUser() user: SessionUser, @Param('id',ParseUUIDPipe) id: string, @Body() dto: ExtendDeadlineDto) {
    return this.sla.extendDeadline(user,id,dto);
  }
}
