import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transport?: Transporter;

  constructor(private readonly config: ConfigService) {}

  async sendPasswordReset(email: string, name: string, link: string): Promise<boolean> {
    const host = this.config.get<string>('MAIL_HOST');
    if (!host) return false;
    try {
      this.transport ??= nodemailer.createTransport({
        host,
        port: this.config.get<number>('MAIL_PORT', 1025),
        secure: false,
      });
      await this.transport.sendMail({
        from: this.config.get<string>('MAIL_FROM', 'no-reply@civicsignal.local'),
        to: email,
        subject: 'Reset your CivicSignal password',
        text: `Hello ${name},\n\nUse this link within 30 minutes to choose a new password:\n${link}\n\nIf you did not request this, you can ignore this message.`,
      });
      return true;
    } catch (error) {
      this.logger.warn(`Password reset email could not be delivered: ${error instanceof Error ? error.message : 'unknown error'}`);
      return false;
    }
  }

  async sendNotification(email: string,name: string,title: string,message: string,link: string): Promise<boolean> {
    const host=this.config.get<string>('MAIL_HOST');if(!host)return false;
    try {
      this.transport??=nodemailer.createTransport({host,port:this.config.get<number>('MAIL_PORT',1025),secure:false});
      await this.transport.sendMail({from:this.config.get<string>('MAIL_FROM','no-reply@civicsignal.local'),to:email,subject:`CivicSignal: ${title}`,text:`Hello ${name},\n\n${message}\n\nOpen your report: ${link}\n\nManage optional email notifications in your CivicSignal account settings.`});
      return true;
    } catch(error) {
      this.logger.warn(`Optional notification email could not be delivered: ${error instanceof Error?error.message:'unknown error'}`);
      return false;
    }
  }
}
