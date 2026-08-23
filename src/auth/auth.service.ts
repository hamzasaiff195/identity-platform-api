import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import {
  AuditAction,
  AuditResource,
  AuthProvider,
  UserStatus,
  VerificationPurpose,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { PasswordService } from './password.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { TokenService } from './token.service';
import { EmailService } from '../../src/email/email.service';
import { VerificationService } from '../../src/verification/verification.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly verificationService: VerificationService,
    private readonly emailService: EmailService,
    private readonly auditService: AuditService,
  ) {}

  // ==========================================================================
  // REGISTER
  // ==========================================================================

  async register(registerDto: RegisterDto) {
    const email = registerDto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: {
        email,
      },
    });

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await this.passwordService.hash(registerDto.password);

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
        },
      });

      await tx.authIdentity.create({
        data: {
          userId: user.id,
          provider: AuthProvider.PASSWORD,
          providerUserId: user.id,
        },
      });

      const verification =
        await this.verificationService.createEmailVerificationChallenge(
          user.id,
          tx,
        );

      return {
        user,
        verification,
      };
    });

    // Email is sent AFTER the transaction commits.
    await this.emailService.sendVerificationEmail(
      result.user.email,
      result.verification.token,
    );

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId: result.user.id,
      action: AuditAction.CREATE,
      resource: AuditResource.USER,
      resourceId: result.user.id,
      metadata: {
        event: 'USER_REGISTERED',
        userId: result.user.id,
        email: result.user.email,
        provider: AuthProvider.PASSWORD,
      },
    });

    return {
      id: result.user.id,
      email: result.user.email,
      status: result.user.status,
      isVerified: result.user.isVerified,
      isEmailVerified: result.user.isEmailVerified,
    };
  }

  // ==========================================================================
  // LOGIN
  // ==========================================================================

  async login(loginDto: LoginDto) {
    const email = loginDto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: {
        email,
      },
      include: {
        authIdentities: {
          where: {
            provider: AuthProvider.PASSWORD,
          },
        },

        systemRoles: {
          where: {
            isActive: true,
            role: {
              scope: 'SYSTEM',
              isActive: true,
              isDeleted: false,
            },
          },
          include: {
            role: {
              include: {
                permissions: {
                  where: {
                    isActive: true,
                  },
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    // ------------------------------------------------------------------------
    // Invalid user
    // ------------------------------------------------------------------------

    if (!user) {
      await this.auditService.record({
        actorId: null,
        action: AuditAction.LOGIN_FAILED,
        resource: AuditResource.USER,
        resourceId: null,
        metadata: {
          email,
          reason: 'USER_NOT_FOUND',
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    // ------------------------------------------------------------------------
    // Inactive / deleted user
    // ------------------------------------------------------------------------

    if (user.isDeleted || user.status !== UserStatus.ACTIVE) {
      await this.auditService.record({
        actorId: user.id,
        action: AuditAction.LOGIN_FAILED,
        resource: AuditResource.USER,
        resourceId: user.id,
        metadata: {
          email: user.email,
          reason: user.isDeleted
            ? 'USER_DELETED'
            : `USER_STATUS_${user.status}`,
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordIdentity = user.authIdentities[0];

    // ------------------------------------------------------------------------
    // No password identity
    // ------------------------------------------------------------------------

    if (!passwordIdentity || !user.passwordHash) {
      await this.auditService.record({
        actorId: user.id,
        action: AuditAction.LOGIN_FAILED,
        resource: AuditResource.USER,
        resourceId: user.id,
        metadata: {
          email: user.email,
          reason: 'PASSWORD_AUTHENTICATION_NOT_AVAILABLE',
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    // ------------------------------------------------------------------------
    // Verify password
    // ------------------------------------------------------------------------

    const passwordValid = await this.passwordService.verify(
      user.passwordHash,
      loginDto.password,
    );

    if (!passwordValid) {
      await this.auditService.record({
        actorId: user.id,
        action: AuditAction.LOGIN_FAILED,
        resource: AuditResource.USER,
        resourceId: user.id,
        metadata: {
          email: user.email,
          reason: 'INVALID_PASSWORD',
        },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    // ------------------------------------------------------------------------
    // Create session
    // ------------------------------------------------------------------------

    const expiresAt = this.tokenService.getRefreshTokenExpiry();

    const session = await this.prisma.session.create({
      data: {
        userId: user.id,

        // Temporary value.
        // Replaced immediately with the real refresh-token hash.
        refreshTokenHash: 'pending',

        expiresAt,
      },

      select: {
        id: true,
        expiresAt: true,
      },
    });

    // ------------------------------------------------------------------------
    // Generate refresh token
    // ------------------------------------------------------------------------

    const refreshToken = this.tokenService.generateRefreshToken(session.id);

    const refreshTokenHash = await this.passwordService.hash(refreshToken);

    await this.prisma.session.update({
      where: {
        id: session.id,
      },
      data: {
        refreshTokenHash,
      },
    });

    // ------------------------------------------------------------------------
    // Generate access token
    // ------------------------------------------------------------------------

    const accessToken = await this.tokenService.generateAccessToken(
      user.id,
      session.id,
    );

    // ------------------------------------------------------------------------
    // AUDIT - SESSION CREATED
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId: user.id,
      action: AuditAction.SESSION_CREATED,
      resource: AuditResource.SESSION,
      resourceId: session.id,
      metadata: {
        userId: user.id,
        sessionId: session.id,
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT - LOGIN
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId: user.id,
      action: AuditAction.LOGIN,
      resource: AuditResource.USER,
      resourceId: user.id,
      metadata: {
        userId: user.id,
        email: user.email,
        sessionId: session.id,
        provider: AuthProvider.PASSWORD,
      },
    });

    // ------------------------------------------------------------------------
    // System roles
    // ------------------------------------------------------------------------

    const systemRoles = user.systemRoles.map((assignment) => ({
      id: assignment.role.id,
      name: assignment.role.name,
      slug: assignment.role.slug,

      permissions: assignment.role.permissions
        .filter(
          (rolePermission) =>
            rolePermission.permission.isActive &&
            !rolePermission.permission.isDeleted,
        )
        .map((rolePermission) => ({
          id: rolePermission.permission.id,
          name: rolePermission.permission.name,
          slug: rolePermission.permission.slug,
          description: rolePermission.permission.description,
        })),
    }));

    return {
      accessToken,
      refreshToken,
      sessionId: session.id,
      expiresAt: session.expiresAt,

      user: {
        id: user.id,
        email: user.email,
        status: user.status,
        isVerified: user.isVerified,
        isEmailVerified: user.isEmailVerified,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },

      systemRoles,
    };
  }

  // ==========================================================================
  // CURRENT USER
  // ==========================================================================

  async getCurrentUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: {
        id: userId,
      },

      include: {
        systemRoles: {
          where: {
            isActive: true,
            removedAt: null,

            role: {
              scope: 'SYSTEM',
              isActive: true,
              isDeleted: false,
            },
          },

          include: {
            role: {
              include: {
                permissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const systemRoles = user.systemRoles
      .filter((assignment) => assignment.role.scope === 'SYSTEM')
      .map((assignment) => ({
        id: assignment.role.id,
        name: assignment.role.name,
        slug: assignment.role.slug,
        scope: assignment.role.scope,

        permissions: assignment.role.permissions
          .filter(
            (rolePermission) =>
              rolePermission.permission.isActive &&
              !rolePermission.permission.isDeleted,
          )
          .map((rolePermission) => ({
            id: rolePermission.permission.id,
            name: rolePermission.permission.name,
            slug: rolePermission.permission.slug,
            description: rolePermission.permission.description,
          })),
      }));

    return {
      id: user.id,
      email: user.email,
      status: user.status,
      isVerified: user.isVerified,
      isEmailVerified: user.isEmailVerified,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      systemRoles,
    };
  }

  // ==========================================================================
  // ACTIVE SESSIONS
  // ==========================================================================

  async getActiveSessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },

      select: {
        id: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
        revokedAt: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });

    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
      current: session.id === currentSessionId,
    }));
  }

  // ==========================================================================
  // LOGOUT CURRENT SESSION
  // ==========================================================================

  async logoutCurrentSession(userId: string, sessionId: string) {
    const session = await this.prisma.session.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
      },
    });

    if (!session) {
      throw new UnauthorizedException('Session is no longer active');
    }

    await this.prisma.session.update({
      where: {
        id: session.id,
      },

      data: {
        revokedAt: new Date(),
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId: userId,
      action: AuditAction.LOGOUT,
      resource: AuditResource.SESSION,
      resourceId: session.id,
      metadata: {
        userId,
        sessionId: session.id,
      },
    });

    return {
      message: 'Logged out successfully',
    };
  }

  // ==========================================================================
  // LOGOUT ALL SESSIONS
  // ==========================================================================

  async logoutAllSessions(userId: string) {
    const now = new Date();

    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },

      data: {
        revokedAt: now,
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId: userId,
      action: AuditAction.LOGOUT_ALL,
      resource: AuditResource.SESSION,
      resourceId: null,
      metadata: {
        userId,
        revokedSessions: result.count,
      },
    });

    return {
      message: 'Logged out from all devices',
      revokedSessions: result.count,
    };
  }

  // ==========================================================================
  // REVOKE ONE SESSION
  // ==========================================================================

  async revokeSession(userId: string, sessionId: string) {
    const session = await this.prisma.session.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
      },
    });

    if (!session) {
      throw new UnauthorizedException('Session not found or already revoked');
    }

    await this.prisma.session.update({
      where: {
        id: session.id,
      },

      data: {
        revokedAt: new Date(),
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId: userId,
      action: AuditAction.LOGOUT,
      resource: AuditResource.SESSION,
      resourceId: session.id,
      metadata: {
        userId,
        sessionId: session.id,
        reason: 'SESSION_REVOKED',
      },
    });

    return {
      message: 'Session revoked successfully',
    };
  }

  // ==========================================================================
  // REFRESH TOKEN
  // ==========================================================================

  async refresh(refreshToken?: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    // Refresh token format:
    //
    // sessionId.randomSecret

    const sessionId = this.tokenService.extractSessionId(refreshToken);

    if (!sessionId) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // ------------------------------------------------------------------------
    // Locate session directly
    // ------------------------------------------------------------------------

    const session = await this.prisma.session.findUnique({
      where: {
        id: sessionId,
      },
    });

    if (!session) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (session.revokedAt) {
      throw new UnauthorizedException('Refresh session revoked');
    }

    if (session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh session expired');
    }

    // ------------------------------------------------------------------------
    // Verify refresh token
    // ------------------------------------------------------------------------

    const valid = await this.passwordService.verify(
      session.refreshTokenHash,
      refreshToken,
    );

    if (!valid) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // ------------------------------------------------------------------------
    // Get user
    // ------------------------------------------------------------------------

    const user = await this.prisma.user.findUnique({
      where: {
        id: session.userId,
      },
    });

    if (!user || user.isDeleted || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User account is not active');
    }

    // ------------------------------------------------------------------------
    // Rotate refresh token
    // ------------------------------------------------------------------------

    const newRefreshToken = this.tokenService.generateRefreshToken(session.id);

    const newRefreshTokenHash =
      await this.passwordService.hash(newRefreshToken);

    const newExpiresAt = this.tokenService.getRefreshTokenExpiry();

    await this.prisma.session.update({
      where: {
        id: session.id,
      },

      data: {
        refreshTokenHash: newRefreshTokenHash,
        expiresAt: newExpiresAt,
      },
    });

    const accessToken = await this.tokenService.generateAccessToken(
      user.id,
      session.id,
    );

    return {
      accessToken,
      refreshToken: newRefreshToken,
      expiresAt: newExpiresAt,
    };
  }

  // ==========================================================================
  // FORGOT PASSWORD
  // ==========================================================================

  async forgotPassword(forgotPasswordDto: ForgotPasswordDto) {
    const email = forgotPasswordDto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: {
        email,
      },
    });

    // ------------------------------------------------------------------------
    // Do not reveal whether an account exists.
    // ------------------------------------------------------------------------

    if (!user) {
      return {
        message:
          'If an account exists for this email, a password reset link has been sent.',
      };
    }

    if (user.isDeleted || user.status !== UserStatus.ACTIVE) {
      return {
        message:
          'If an account exists for this email, a password reset link has been sent.',
      };
    }

    const result = await this.verificationService.createPasswordResetChallenge(
      user.id,
    );

    await this.emailService.sendPasswordResetEmail(user.email, result.token);

    return {
      message:
        'If an account exists for this email, a password reset link has been sent.',
    };
  }

  // ==========================================================================
  // RESET PASSWORD
  // ==========================================================================

  async resetPassword(resetPasswordDto: ResetPasswordDto) {
    const newPasswordHash = await this.passwordService.hash(
      resetPasswordDto.password,
    );

    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      /**
       * Atomically consume the reset token.
       *
       * If another request already consumed it,
       * this throws and the transaction rolls back.
       */
      const challenge =
        await this.verificationService.consumePasswordResetChallenge(
          resetPasswordDto.token,
          tx,
        );

      /**
       * Update password.
       */
      await tx.user.update({
        where: {
          id: challenge.userId,
        },
        data: {
          passwordHash: newPasswordHash,
          passwordUpdatedAt: now,
        },
      });

      /**
       * Invalidate all other active password-reset challenges.
       */
      await tx.verificationChallenge.updateMany({
        where: {
          userId: challenge.userId,
          purpose: VerificationPurpose.PASSWORD_RESET,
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

      /**
       * Revoke every existing session.
       *
       * This forces the user to authenticate again
       * after resetting their password.
       */
      const revokedSessions = await tx.session.updateMany({
        where: {
          userId: challenge.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return {
        userId: challenge.userId,
        challengeId: challenge.id,
        revokedSessions: revokedSessions.count,
      };
    });

    /**
     * Audit only after the transaction succeeds.
     *
     * We intentionally do not put the audit call inside the
     * Prisma transaction because AuditService uses its own Prisma
     * client and should not participate in the password-reset
     * transaction unless explicitly designed for transaction propagation.
     */
    await this.auditService.record({
      actorId: result.userId,
      action: AuditAction.UPDATE,
      resource: AuditResource.USER,
      resourceId: result.userId,
      metadata: {
        action: 'PASSWORD_RESET',
        challengeId: result.challengeId,
        revokedSessions: result.revokedSessions,
      },
    });

    return {
      message: 'Password has been reset successfully. Please log in again.',
    };
  }
}
