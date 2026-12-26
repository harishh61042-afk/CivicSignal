import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { AccessTokenGuard, CurrentUser, SessionUser } from '../common';
import { SendComplaintMessageDto } from './complaint-messages.dto';
import { ComplaintMessagesService } from './complaint-messages.service';

@Controller('complaints')
@UseGuards(AccessTokenGuard)
export class ComplaintMessagesController {
  constructor(private readonly messages: ComplaintMessagesService) {}

  @Get('messages/unread-count')
  unread(@CurrentUser() user: SessionUser) { return this.messages.unreadCount(user); }

  @Get(':complaintId/messages')
  list(@CurrentUser() user: SessionUser,@Param('complaintId',ParseUUIDPipe) id: string) { return this.messages.list(user,id); }

  @Post(':complaintId/messages')
  @Throttle({default:{limit:8,ttl:60_000}})
  @UseInterceptors(FilesInterceptor('images',3,{limits:{fileSize:5*1024*1024,files:3}}))
  send(@CurrentUser() user: SessionUser,@Param('complaintId',ParseUUIDPipe) id: string,@Body() dto: SendComplaintMessageDto,@UploadedFiles() files: Express.Multer.File[]) {
    return this.messages.send(user,id,dto.body,files??[]);
  }
}
