import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { AuditAction, AuditResource, UserStatus } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { PasswordService } from '../../src/auth/password.service';
import { EmailService } from '../../src/email/email.service';
import { VerificationService } from '../../src/verification/verification.service';

import { ListUsersDto } from './dto/list-users.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { CreateUserDto } from './dto/create-user.dto';

import { AuditService } from '../audit/audit.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly emailService: EmailService,
    private readonly verificationService: VerificationService,
    private readonly auditService: AuditService,
  ) {}

  // ==========================================================================
  // CREATE USER
  // ==========================================================================

  async createUser(actorId: string, createUserDto: CreateUserDto) {
    const email = createUserDto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findFirst({
      where: {
        email,
        isDeleted: false,
      },
      select: {
        id: true,
      },
    });

    if (existingUser) {
      throw new ConflictException('Email is already in use');
    }

    const passwordHash = await this.passwordService.hash(
      createUserDto.password,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          status: UserStatus.ACTIVE,
          isVerified: false,
          isEmailVerified: false,
        },
        select: {
          id: true,
          email: true,
          status: true,
          isVerified: true,
          isEmailVerified: true,
          isDeleted: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
        },
      });

      await tx.authIdentity.create({
        data: {
          userId: user.id,
          provider: 'PASSWORD',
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

    // Send email only after DB transaction commits.
    await this.emailService.sendVerificationEmail(
      result.user.email,
      result.verification.token,
    );

    // Audit after successful creation.
    await this.auditService.record({
      actorId,
      action: AuditAction.CREATE,
      resource: AuditResource.USER,
      resourceId: result.user.id,
      metadata: {
        email: result.user.email,
        status: result.user.status,
        isEmailVerified: result.user.isEmailVerified,
      },
    });

    return {
      message: 'User created successfully',
      user: result.user,
    };
  }

  // ==========================================================================
  // GET USERS
  // ==========================================================================

  async findAll(listUsersDto: ListUsersDto) {
    const page = Math.max(listUsersDto.page ?? 1, 1);
    const limit = Math.min(Math.max(listUsersDto.limit ?? 10, 1), 100);

    const skip = (page - 1) * limit;
    const search = listUsersDto.search?.trim();

    const where = {
      isDeleted: false,

      ...(listUsersDto.status
        ? {
            status: listUsersDto.status,
          }
        : {}),

      ...(search
        ? {
            email: {
              contains: search,
              mode: 'insensitive' as const,
            },
          }
        : {}),
    };

    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,

        select: {
          id: true,
          email: true,
          status: true,
          isDeleted: true,
          isVerified: true,
          isEmailVerified: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
        },

        orderBy: {
          createdAt: 'desc',
        },

        skip,
        take: limit,
      }),

      this.prisma.user.count({
        where,
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      users,

      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  }

  // ==========================================================================
  // GET USER
  // ==========================================================================

  async getUserById(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isDeleted: false,
      },

      select: {
        id: true,
        email: true,
        status: true,
        isDeleted: true,
        isVerified: true,
        isEmailVerified: true,
        createdAt: true,
        updatedAt: true,
        emailVerifiedAt: true,
        passwordUpdatedAt: true,
        deletedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  // ==========================================================================
  // UPDATE USER STATUS
  // ==========================================================================

  async updateStatus(
    actorId: string,
    userId: string,
    updateUserStatusDto: UpdateUserStatusDto,
  ) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isDeleted: false,
      },

      select: {
        id: true,
        email: true,
        status: true,
        isDeleted: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const newStatus = updateUserStatusDto.status;
    const previousStatus = user.status;

    if (previousStatus === newStatus) {
      return {
        message: 'User status is already set to this value',

        user: {
          id: user.id,
          email: user.email,
          status: user.status,
          isDeleted: user.isDeleted,
        },
      };
    }

    const updatedUser = await this.prisma.user.update({
      where: {
        id: userId,
      },

      data: {
        status: newStatus,
      },

      select: {
        id: true,
        email: true,
        status: true,
        isDeleted: true,
        isVerified: true,
        isEmailVerified: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
      },
    });

    let revokedSessions = 0;

    if (
      newStatus === UserStatus.INACTIVE ||
      newStatus === UserStatus.SUSPENDED
    ) {
      const result = await this.prisma.session.updateMany({
        where: {
          userId,
          revokedAt: null,
        },

        data: {
          revokedAt: new Date(),
        },
      });

      revokedSessions = result.count;
    }

    await this.auditService.record({
      actorId,
      action: AuditAction.UPDATE,
      resource: AuditResource.USER,
      resourceId: userId,

      metadata: {
        field: 'status',
        previousStatus,
        newStatus,
        revokedSessions,
      },
    });

    return {
      message: 'User status updated successfully',
      user: updatedUser,
    };
  }

  // ==========================================================================
  // DELETE USER
  // ==========================================================================

  async deleteUser(actorId: string, id: string) {
    const user = await this.prisma.user.findUnique({
      where: {
        id,
      },

      select: {
        id: true,
        email: true,
        status: true,
        isDeleted: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.isDeleted) {
      throw new ConflictException('User is already deleted');
    }

    const deletedAt = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: {
          id,
        },

        data: {
          isDeleted: true,
          deletedAt,
        },
      });

      await tx.session.updateMany({
        where: {
          userId: id,
          revokedAt: null,
        },

        data: {
          revokedAt: deletedAt,
        },
      });
    });

    await this.auditService.record({
      actorId,
      action: AuditAction.DELETE,
      resource: AuditResource.USER,
      resourceId: id,

      metadata: {
        email: user.email,
        previousStatus: user.status,
        deletedAt: deletedAt.toISOString(),
        sessionsRevoked: true,
      },
    });

    return {
      message: 'User deleted successfully',
    };
  }

  // ==========================================================================
  // RESTORE USER
  // ==========================================================================

  async restoreUser(actorId: string, id: string) {
    const user = await this.prisma.user.findUnique({
      where: {
        id,
      },

      select: {
        id: true,
        email: true,
        isDeleted: true,
        deletedAt: true,
        status: true,
        isVerified: true,
        isEmailVerified: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.isDeleted) {
      throw new ConflictException('User is not deleted');
    }

    const restoredUser = await this.prisma.user.update({
      where: {
        id,
      },

      data: {
        isDeleted: false,
        deletedAt: null,
        status: UserStatus.ACTIVE,
      },

      select: {
        id: true,
        email: true,
        status: true,
        isDeleted: true,
        isVerified: true,
        isEmailVerified: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
      },
    });

    await this.auditService.record({
      actorId,
      action: AuditAction.RESTORE,
      resource: AuditResource.USER,
      resourceId: id,

      metadata: {
        email: user.email,
        previousStatus: user.status,
        restoredStatus: UserStatus.ACTIVE,
        previousDeletedAt: user.deletedAt?.toISOString() ?? null,
      },
    });

    return {
      message: 'User restored successfully',
      user: restoredUser,
    };
  }

  // ==========================================================================
  // REVOKE USER SESSIONS
  // ==========================================================================

  async revokeUserSessions(actorId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isDeleted: false,
      },

      select: {
        id: true,
        email: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const revokedAt = new Date();

    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },

      data: {
        revokedAt,
      },
    });

    if (result.count > 0) {
      await this.auditService.record({
        actorId,
        action: AuditAction.LOGOUT_ALL,
        resource: AuditResource.SESSION,
        resourceId: userId,

        metadata: {
          targetUserId: userId,
          targetUserEmail: user.email,
          revokedSessions: result.count,
          revokedAt: revokedAt.toISOString(),
        },
      });
    }

    return {
      message: 'All user sessions have been revoked',
      revokedSessions: result.count,
    };
  }

  // ==========================================================================
  // UPDATE USER
  // ==========================================================================

  async updateUser(
    actorId: string,
    userId: string,
    updateUserDto: UpdateUserDto,
  ) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isDeleted: false,
      },

      select: {
        id: true,
        email: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const email = updateUserDto.email?.trim().toLowerCase();

    // ------------------------------------------------------------------------
    // Check email uniqueness
    // ------------------------------------------------------------------------

    if (email && email !== user.email) {
      const existingUser = await this.prisma.user.findFirst({
        where: {
          email,

          id: {
            not: userId,
          },

          isDeleted: false,
        },

        select: {
          id: true,
        },
      });

      if (existingUser) {
        throw new ConflictException('Email is already in use');
      }
    }

    const data: {
      email?: string;
      passwordHash?: string;
      passwordUpdatedAt?: Date;
    } = {};

    // ------------------------------------------------------------------------
    // Email
    // ------------------------------------------------------------------------

    const emailChanged = Boolean(email && email !== user.email);

    if (emailChanged) {
      data.email = email;
    }

    // ------------------------------------------------------------------------
    // Password
    // ------------------------------------------------------------------------

    const passwordChanged = Boolean(updateUserDto.password);

    if (updateUserDto.password) {
      data.passwordHash = await this.passwordService.hash(
        updateUserDto.password,
      );

      data.passwordUpdatedAt = new Date();
    }

    // ------------------------------------------------------------------------
    // Nothing to update
    // ------------------------------------------------------------------------

    if (Object.keys(data).length === 0) {
      throw new ConflictException('No user fields were provided for update');
    }

    // ------------------------------------------------------------------------
    // Update user
    // ------------------------------------------------------------------------

    const updatedUser = await this.prisma.user.update({
      where: {
        id: userId,
      },

      data,

      select: {
        id: true,
        email: true,
        status: true,
        isDeleted: true,
        isVerified: true,
        isEmailVerified: true,
        createdAt: true,
        updatedAt: true,
        passwordUpdatedAt: true,
      },
    });

    let revokedSessions = 0;

    // ------------------------------------------------------------------------
    // Password change invalidates all existing sessions.
    // ------------------------------------------------------------------------

    if (passwordChanged) {
      const result = await this.prisma.session.updateMany({
        where: {
          userId,
          revokedAt: null,
        },

        data: {
          revokedAt: new Date(),
        },
      });

      revokedSessions = result.count;
    }

    // ------------------------------------------------------------------------
    // Audit update
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId,
      action: AuditAction.UPDATE,
      resource: AuditResource.USER,
      resourceId: userId,

      metadata: {
        emailChanged,
        passwordChanged,
        previousEmail: emailChanged ? user.email : undefined,
        newEmail: emailChanged ? updatedUser.email : undefined,
        sessionsRevoked: revokedSessions,
      },
    });

    return {
      message: 'User updated successfully',
      user: updatedUser,
    };
  }
}
