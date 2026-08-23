import { Body, Controller, Post } from '@nestjs/common';

import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { VerificationService } from './verification.service';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResendEmailVerificationDto } from './dto/resend-verification-email.dto';

@ApiTags('Verification')
@Controller('verification')
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  @Post('email')
  @ApiOperation({
    summary: 'Verify email address',
    description:
      'Verifies the email address using the token sent to the user email.',
  })
  @ApiBody({
    type: VerifyEmailDto,
  })
  @ApiResponse({
    status: 200,
    description: 'Email address verified successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid, expired, or already-used verification token.',
  })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.verificationService.verifyEmail(dto.token);
  }

  @Post('email/resend')
  @ApiOperation({
    summary: 'Resend email verification',
    description:
      'Generates a new email verification token and sends a new verification email.',
  })
  @ApiBody({
    type: ResendEmailVerificationDto,
  })
  @ApiResponse({
    status: 200,
    description: 'Verification email request processed successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request.',
  })
  async resendEmailVerification(
    @Body()
    dto: ResendEmailVerificationDto,
  ) {
    return this.verificationService.resendEmailVerification(dto.email);
  }
}
