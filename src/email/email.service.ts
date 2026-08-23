import { Injectable } from '@nestjs/common';

import { MailtrapProvider } from './providers/mailtrap.provider';

@Injectable()
export class EmailService {
  constructor(private readonly mailtrapProvider: MailtrapProvider) {}

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    await this.mailtrapProvider.sendVerificationEmail(email, token);
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    await this.mailtrapProvider.sendPasswordResetEmail(email, token);
  }
}
