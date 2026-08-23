import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { MailtrapProvider } from './providers/mailtrap.provider';

@Module({
  providers: [EmailService, MailtrapProvider],
  exports: [EmailService, MailtrapProvider],
})
export class EmailModule {}
