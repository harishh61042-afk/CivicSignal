import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard, CurrentUser, SessionUser } from '../common';
import { NotificationPreferenceDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(AccessTokenGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get() list(@CurrentUser() user: SessionUser) { return this.notifications.list(user); }
  @Patch(':id/read') markRead(@CurrentUser() user: SessionUser,@Param('id',ParseUUIDPipe) id: string) { return this.notifications.markRead(user,id); }
  @Post('read-all') markAllRead(@CurrentUser() user: SessionUser) { return this.notifications.markAllRead(user); }
  @Get('preferences') preferences(@CurrentUser() user: SessionUser) { return this.notifications.preferences(user); }
  @Patch('preferences') updatePreferences(@CurrentUser() user: SessionUser,@Body() dto: NotificationPreferenceDto) { return this.notifications.updatePreferences(user,dto); }
}
