import { BadRequestException, Injectable } from '@nestjs/common';

import {
  AuditAction,
  AuditResource,
  Prisma,
  VerificationChannel,
  VerificationPurpose,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { AuditService } from '../audit/audit.service';
import { ChallengeTokenService } from './challenge-token.service';

@Injectable()
export class VerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly auditService: AuditService,
    private readonly challengeTokenService: ChallengeTokenService,
  ) {}

  // =========================================================
  // EMAIL VERIFICATION
  // =========================================================

  /**
   * Create a new email verification challenge.
   *
   * Any previous active email verification challenge
   * for this user is invalidated first.
   */
  async createEmailVerificationChallenge(
    userId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;

    await db.verificationChallenge.updateMany({
      where: {
        userId,
        purpose: VerificationPurpose.EMAIL_VERIFICATION,
        channel: VerificationChannel.EMAIL,
        usedAt: null,
        invalidatedAt: null,
      },
      data: {
        invalidatedAt: new Date(),
      },
    });

    const token = this.challengeTokenService.generate();
    const secretHash = this.challengeTokenService.hash(token);

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const challenge = await db.verificationChallenge.create({
      data: {
        userId,
        channel: VerificationChannel.EMAIL,
        purpose: VerificationPurpose.EMAIL_VERIFICATION,
        secretHash,
        expiresAt,
      },
    });

    return {
      challenge,
      token,
    };
  }

  /**
   * Verify user's email address.
   *
   * The challenge is consumed atomically so that the same
   * verification token cannot be successfully used twice
   * under concurrent requests.
   */
  async verifyEmail(token: string) {
    const secretHash = this.challengeTokenService.hash(token);

    const challenge = await this.prisma.verificationChallenge.findUnique({
      where: {
        secretHash,
      },
      select: {
        id: true,
        userId: true,
        purpose: true,
        channel: true,
        usedAt: true,
        invalidatedAt: true,
        expiresAt: true,
      },
    });

    if (!challenge) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    if (
      challenge.purpose !== VerificationPurpose.EMAIL_VERIFICATION ||
      challenge.channel !== VerificationChannel.EMAIL
    ) {
      throw new BadRequestException('Invalid verification token');
    }

    if (challenge.usedAt) {
      throw new BadRequestException('Verification token has already been used');
    }

    if (challenge.invalidatedAt) {
      throw new BadRequestException('Verification token is no longer valid');
    }

    if (challenge.expiresAt <= new Date()) {
      throw new BadRequestException('Verification token has expired');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      /**
       * Atomically consume the challenge.
       *
       * Only the first concurrent request can update this row.
       */
      const consumed = await tx.verificationChallenge.updateMany({
        where: {
          id: challenge.id,
          usedAt: null,
          invalidatedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          usedAt: now,
        },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException('Invalid or expired verification token');
      }

      const user = await tx.user.findUnique({
        where: {
          id: challenge.userId,
        },
        select: {
          id: true,
          isDeleted: true,
        },
      });

      if (!user || user.isDeleted) {
        throw new BadRequestException('Verification user not found');
      }

      await tx.user.update({
        where: {
          id: challenge.userId,
        },
        data: {
          isVerified: true,
          isEmailVerified: true,
          emailVerifiedAt: now,
        },
      });

      /**
       * Invalidate any other active email verification challenges.
       */
      await tx.verificationChallenge.updateMany({
        where: {
          userId: challenge.userId,
          purpose: VerificationPurpose.EMAIL_VERIFICATION,
          channel: VerificationChannel.EMAIL,
          usedAt: null,
          invalidatedAt: null,
          id: {
            not: challenge.id,
          },
        },
        data: {
          invalidatedAt: now,
        },
      });

      return {
        userId: challenge.userId,
      };
    });

    /**
     * Audit only after the transaction succeeds.
     *
     * Never store the verification token or secret hash.
     */
    await this.auditService.record({
      actorId: result.userId,
      action: AuditAction.EMAIL_VERIFIED,
      resource: AuditResource.USER,
      resourceId: result.userId,
      metadata: {
        method: 'email_verification',
      },
    });

    return {
      message: 'Email verified successfully',
    };
  }

  /**
   * Resend email verification.
   *
   * Does not reveal whether an account exists.
   */
  async resendEmailVerification(email: string) {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
      select: {
        id: true,
        email: true,
        isDeleted: true,
        isEmailVerified: true,
      },
    });

    if (!user || user.isDeleted) {
      return {
        message:
          'If an account exists for this email, a verification email has been sent.',
      };
    }

    if (user.isEmailVerified) {
      return {
        message: 'Email is already verified',
      };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      return this.createEmailVerificationChallenge(user.id, tx);
    });

    await this.emailService.sendVerificationEmail(user.email, result.token);

    /**
     * Audit after the challenge transaction and email
     * dispatch both succeed.
     *
     * Never store the token.
     */
    await this.auditService.record({
      actorId: user.id,
      action: AuditAction.EMAIL_VERIFICATION_REQUESTED,
      resource: AuditResource.USER,
      resourceId: user.id,
      metadata: {
        method: 'email',
        type: 'resend',
      },
    });

    return {
      message:
        'If an account exists for this email, a verification email has been sent.',
    };
  }

  // =========================================================
  // PASSWORD RESET
  // =========================================================

  /**
   * Create a password reset challenge.
   *
   * Only one active password reset challenge can exist
   * for a user.
   */
  async createPasswordResetChallenge(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.verificationChallenge.updateMany({
        where: {
          userId,
          purpose: VerificationPurpose.PASSWORD_RESET,
          channel: VerificationChannel.EMAIL,
          usedAt: null,
          invalidatedAt: null,
        },
        data: {
          invalidatedAt: new Date(),
        },
      });

      const token = this.challengeTokenService.generate();
      const secretHash = this.challengeTokenService.hash(token);

      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      const challenge = await tx.verificationChallenge.create({
        data: {
          userId,
          channel: VerificationChannel.EMAIL,
          purpose: VerificationPurpose.PASSWORD_RESET,
          secretHash,
          expiresAt,
        },
      });

      return {
        challenge,
        token,
      };
    });
  }

  /**
   * Find and validate a password reset challenge.
   *
   * This performs validation only.
   * Actual consumption must happen through
   * consumePasswordResetChallenge().
   */
  async getValidPasswordResetChallenge(token: string) {
    const secretHash = this.challengeTokenService.hash(token);

    const challenge = await this.prisma.verificationChallenge.findUnique({
      where: {
        secretHash,
      },
    });

    if (!challenge) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    if (
      challenge.purpose !== VerificationPurpose.PASSWORD_RESET ||
      challenge.channel !== VerificationChannel.EMAIL
    ) {
      throw new BadRequestException('Invalid password reset token');
    }

    if (challenge.usedAt) {
      throw new BadRequestException(
        'Password reset token has already been used',
      );
    }

    if (challenge.invalidatedAt) {
      throw new BadRequestException('Password reset token is no longer valid');
    }

    if (challenge.expiresAt <= new Date()) {
      throw new BadRequestException('Password reset token has expired');
    }

    return challenge;
  }

  // =========================================================
  // CHALLENGE MANAGEMENT
  // =========================================================

  /**
   * Mark a verification challenge as used.
   */
  async markChallengeUsed(challengeId: string, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;

    return db.verificationChallenge.update({
      where: {
        id: challengeId,
      },
      data: {
        usedAt: new Date(),
      },
    });
  }

  /**
   * Invalidate all active password reset challenges
   * for a user.
   */
  async invalidatePasswordResetChallenges(
    userId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;

    return db.verificationChallenge.updateMany({
      where: {
        userId,
        purpose: VerificationPurpose.PASSWORD_RESET,
        channel: VerificationChannel.EMAIL,
        usedAt: null,
        invalidatedAt: null,
      },
      data: {
        invalidatedAt: new Date(),
      },
    });
  }

  // =========================================================
  // PASSWORD RESET CHALLENGE CONSUMPTION
  // =========================================================

  /**
   * Atomically consume a password reset challenge.
   *
   * IMPORTANT:
   * This method does not create an audit record because it
   * operates inside the caller's transaction.
   *
   * The caller should audit PASSWORD_RESET_COMPLETED only
   * after the password update transaction commits.
   */
  async consumePasswordResetChallenge(
    token: string,
    tx: Prisma.TransactionClient,
  ) {
    const secretHash = this.challengeTokenService.hash(token);

    const challenge = await tx.verificationChallenge.findUnique({
      where: {
        secretHash,
      },
      select: {
        id: true,
        userId: true,
        purpose: true,
        channel: true,
        expiresAt: true,
        usedAt: true,
        invalidatedAt: true,
      },
    });

    if (!challenge) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    if (
      challenge.purpose !== VerificationPurpose.PASSWORD_RESET ||
      challenge.channel !== VerificationChannel.EMAIL
    ) {
      throw new BadRequestException('Invalid password reset token');
    }

    const now = new Date();

    /**
     * Atomic claim.
     *
     * Prevents two concurrent requests from using
     * the same password reset token.
     */
    const result = await tx.verificationChallenge.updateMany({
      where: {
        id: challenge.id,
        usedAt: null,
        invalidatedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        usedAt: now,
      },
    });

    if (result.count !== 1) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    return {
      id: challenge.id,
      userId: challenge.userId,
    };
  }

  // =========================================================
  // CLEANUP
  // =========================================================

  /**
   * Remove challenges that can no longer be used.
   *
   * This prevents the verification_challenges table
   * from growing indefinitely.
   */
  async cleanupChallenges() {
    return this.prisma.verificationChallenge.deleteMany({
      where: {
        OR: [
          {
            expiresAt: {
              lt: new Date(),
            },
          },
          {
            usedAt: {
              not: null,
            },
          },
          {
            invalidatedAt: {
              not: null,
            },
          },
        ],
      },
    });
  }
}
