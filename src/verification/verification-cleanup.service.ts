import { Injectable } from '@nestjs/common';

import { Cron, CronExpression } from '@nestjs/schedule';

import { VerificationService } from './verification.service';

@Injectable()
export class VerificationCleanupService {
  constructor(private readonly verificationService: VerificationService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async cleanup() {
    console.log('Clearing all Verification Challenges...');
    await this.verificationService.cleanupChallenges();
  }
}
