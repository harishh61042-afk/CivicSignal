import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ComplaintsController } from './complaints.controller';
import { ComplaintsService } from './complaints.service';
import { PriorityService } from './priority.service';
import { MailModule } from '../mail/mail.module';
import { ComplaintMessagesController } from './complaint-messages.controller';
import { ComplaintMessagesService } from './complaint-messages.service';

@Module({ imports: [AuthModule,MailModule], controllers: [ComplaintsController,ComplaintMessagesController], providers: [ComplaintsService,PriorityService,ComplaintMessagesService] })
export class ComplaintsModule {}
