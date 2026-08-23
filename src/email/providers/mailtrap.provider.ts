import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailtrapProvider implements OnModuleInit {
  private readonly transporter: nodemailer.Transporter;

  private readonly from: string;
  private readonly frontendUrl: string;

  constructor(private readonly configService: ConfigService) {
    console.log('🔥 MAILTRAP PROVIDER CONSTRUCTOR CALLED');

    const host = this.configService.getOrThrow<string>('MAILTRAP_HOST');

    const port = Number(this.configService.getOrThrow<string>('MAILTRAP_PORT'));

    const username = this.configService.getOrThrow<string>('MAILTRAP_USERNAME');

    const password = this.configService.getOrThrow<string>('MAILTRAP_PASSWORD');

    this.from = this.configService.getOrThrow<string>('EMAIL_FROM');

    this.frontendUrl = this.configService.getOrThrow<string>('FRONTEND_URL');

    console.log('🔥 MAILTRAP CONFIG:', {
      host,
      port,
      usernameExists: !!username,
      passwordExists: !!password,
      from: this.from,
      frontendUrl: this.frontendUrl,
    });

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user: username,
        pass: password,
      },
    });
  }

  async onModuleInit() {
    await this.verifyConnection();
  }

  private async verifyConnection(): Promise<void> {
    try {
      await this.transporter.verify();

      console.log('✅ MAILTRAP SMTP CONNECTION SUCCESSFUL');
    } catch (error) {
      console.error('❌ MAILTRAP SMTP CONNECTION FAILED:', error);
    }
  }

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    const verificationUrl = `${this.frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;

    const info = await this.transporter.sendMail({
      from: this.from,
      to: email,
      subject: 'Verify your email address',
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8" />
            <title>Verify your email</title>
          </head>

          <body>
            <h2>Verify your email address</h2>

            <p>
              Thanks for creating an account.
              Please verify your email address.
            </p>

            <p>
              <a
                href="${verificationUrl}"
                target="_blank"
                rel="noopener noreferrer"
              >
                Verify Email
              </a>
            </p>

            <p>
              This verification link expires in 24 hours.
            </p>

            <p>
              If you didn't create this account,
              you can safely ignore this email.
            </p>
          </body>
        </html>
      `,
    });

    console.log('📧 Verification email sent:', {
      to: email,
      messageId: info.messageId,
      response: info.response,
    });
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    const resetUrl = `${this.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;

    const info = await this.transporter.sendMail({
      from: this.from,
      to: email,
      subject: 'Reset your password',
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8" />
            <title>Reset your password</title>
          </head>

          <body>
            <h2>Reset your password</h2>

            <p>
              We received a request to reset your password.
            </p>

            <p>
              <a
                href="${resetUrl}"
                target="_blank"
                rel="noopener noreferrer"
              >
                Reset Password
              </a>
            </p>

            <p>
              This password reset link expires in 30 minutes.
            </p>

            <p>
              If you didn't request a password reset,
              you can safely ignore this email.
            </p>
          </body>
        </html>
      `,
    });

    console.log('📧 Password reset email sent:', {
      to: email,
      messageId: info.messageId,
      response: info.response,
    });
  }
}
