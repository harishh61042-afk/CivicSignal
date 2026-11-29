import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ComplaintsController } from './complaints.controller';
import { ComplaintsService } from './complaints.service';
import { PriorityService } from './priority.service';
import { MailModule } from '../mail/mail.module';

@Module({ imports: [AuthModule,MailModule], controllers: [ComplaintsController], providers: [ComplaintsService,PriorityService] })
export class ComplaintsModule {}
