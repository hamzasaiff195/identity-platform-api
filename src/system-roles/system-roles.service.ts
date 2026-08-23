import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { AuditAction, AuditResource } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class SystemRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ==========================================================================
  // ASSIGN SYSTEM ROLE
  // ==========================================================================

  async assignRole(actorId: string, userId: string, roleId: string) {
    // ------------------------------------------------------------------------
    // Verify target user
    // ------------------------------------------------------------------------

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isDeleted: false,
      },
      select: {
        id: true,
        email: true,
        status: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // ------------------------------------------------------------------------
    // Verify system role
    // ------------------------------------------------------------------------

    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        scope: 'SYSTEM',
        tenantId: null,
        isActive: true,
        isDeleted: false,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        scope: true,
      },
    });

    if (!role) {
      throw new NotFoundException('System role not found');
    }

    // ------------------------------------------------------------------------
    // Check existing assignment
    // ------------------------------------------------------------------------

    const existing = await this.prisma.systemRoleUser.findUnique({
      where: {
        userId_roleId: {
          userId,
          roleId,
        },
      },
      select: {
        id: true,
        isActive: true,
      },
    });

    if (existing?.isActive) {
      throw new ConflictException('User already has this system role');
    }

    // ------------------------------------------------------------------------
    // Create or restore assignment
    // ------------------------------------------------------------------------

    const assignment = await this.prisma.systemRoleUser.upsert({
      where: {
        userId_roleId: {
          userId,
          roleId,
        },
      },

      update: {
        isActive: true,
        removedAt: null,
        assignedAt: new Date(),
        assignedBy: actorId,
      },

      create: {
        userId,
        roleId,
        assignedBy: actorId,
      },

      include: {
        role: true,

        user: {
          select: {
            id: true,
            email: true,
            status: true,
          },
        },
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId,

      action: AuditAction.CREATE,

      resource: AuditResource.SYSTEM,

      resourceId: assignment.id,

      metadata: {
        targetUserId: user.id,
        targetUserEmail: user.email,

        roleId: role.id,
        roleName: role.name,
        roleSlug: role.slug,

        assignmentId: assignment.id,
      },
    });

    // ------------------------------------------------------------------------
    // RESPONSE
    // ------------------------------------------------------------------------

    return {
      message: 'System role assigned successfully',
      assignment,
    };
  }

  // ==========================================================================
  // REMOVE SYSTEM ROLE
  // ==========================================================================

  async removeRole(actorId: string, userId: string, roleId: string) {
    // ------------------------------------------------------------------------
    // Find active assignment
    // ------------------------------------------------------------------------

    const assignment = await this.prisma.systemRoleUser.findUnique({
      where: {
        userId_roleId: {
          userId,
          roleId,
        },
      },

      include: {
        role: {
          select: {
            id: true,
            name: true,
            slug: true,
            scope: true,
          },
        },

        user: {
          select: {
            id: true,
            email: true,
            status: true,
          },
        },
      },
    });

    if (!assignment || !assignment.isActive) {
      throw new NotFoundException('System role assignment not found');
    }

    const removedAt = new Date();

    // ------------------------------------------------------------------------
    // Soft remove assignment
    // ------------------------------------------------------------------------

    await this.prisma.systemRoleUser.update({
      where: {
        id: assignment.id,
      },

      data: {
        isActive: false,
        removedAt,
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId,

      action: AuditAction.DELETE,

      resource: AuditResource.SYSTEM,

      resourceId: assignment.id,

      metadata: {
        targetUserId: assignment.user.id,
        targetUserEmail: assignment.user.email,

        roleId: assignment.role.id,
        roleName: assignment.role.name,
        roleSlug: assignment.role.slug,

        assignmentId: assignment.id,

        removedAt: removedAt.toISOString(),
      },
    });

    // ------------------------------------------------------------------------
    // RESPONSE
    // ------------------------------------------------------------------------

    return {
      message: 'System role removed successfully',
    };
  }

  // ==========================================================================
  // GET USER SYSTEM ROLES
  // ==========================================================================

  async findUserRoles(userId: string) {
    // ------------------------------------------------------------------------
    // Verify user exists
    // ------------------------------------------------------------------------

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isDeleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // ------------------------------------------------------------------------
    // Get active system roles
    // ------------------------------------------------------------------------

    return this.prisma.systemRoleUser.findMany({
      where: {
        userId,

        isActive: true,

        removedAt: null,

        role: {
          scope: 'SYSTEM',
          isActive: true,
          isDeleted: false,
        },
      },

      include: {
        role: true,
      },

      orderBy: {
        assignedAt: 'asc',
      },
    });
  }
}
