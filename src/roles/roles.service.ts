import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';

import { AuditAction, AuditResource } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { AiIndexingService } from '../ai/indexing/ai-indexing.service';

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly aiIndexingService: AiIndexingService,
  ) {}

  // ============================================================
  // AUTHORIZATION HELPERS
  // ============================================================

  private async isSuperAdmin(userId: string): Promise<boolean> {
    const assignment = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId,
        isActive: true,
        removedAt: null,

        role: {
          slug: 'super-admin',
          scope: 'SYSTEM',
          isActive: true,
          isDeleted: false,
        },
      },

      select: {
        id: true,
      },
    });

    return !!assignment;
  }

  private async requireTenantPermission(
    userId: string,
    tenantId: string,
    permissionSlug: string,
  ) {
    // ----------------------------------------------------------
    // SUPER ADMIN
    // ----------------------------------------------------------

    const superAdmin = await this.isSuperAdmin(userId);

    if (superAdmin) {
      return null;
    }

    // ----------------------------------------------------------
    // TENANT MEMBERSHIP
    // ----------------------------------------------------------

    const membership = await this.prisma.tenantMember.findFirst({
      where: {
        tenantId,
        userId,
        isActive: true,
        removedAt: null,

        tenant: {
          isActive: true,
          isDeleted: false,
        },
      },
    });

    if (!membership) {
      throw new NotFoundException('Tenant not found');
    }

    // ----------------------------------------------------------
    // TENANT ROLE → PERMISSION
    // ----------------------------------------------------------

    const rolePermission = await this.prisma.tenantMemberRole.findFirst({
      where: {
        tenantMemberId: membership.id,
        isActive: true,
        removedAt: null,

        role: {
          tenantId,
          scope: 'TENANT',
          isActive: true,
          isDeleted: false,

          permissions: {
            some: {
              isActive: true,
              removedAt: null,

              permission: {
                slug: permissionSlug,
                isActive: true,
                isDeleted: false,
              },
            },
          },
        },
      },
    });

    if (!rolePermission) {
      throw new ForbiddenException(`Missing permission: ${permissionSlug}`);
    }

    return membership;
  }

  // ============================================================
  // ROLE AUTHORIZATION
  // ============================================================

  private async authorizeRoleManagement(
    userId: string,
    role: {
      scope: string;
      tenantId: string | null;
    },
  ) {
    // ----------------------------------------------------------
    // SYSTEM ROLE
    // ----------------------------------------------------------

    if (role.scope === 'SYSTEM') {
      const superAdmin = await this.isSuperAdmin(userId);

      if (!superAdmin) {
        throw new ForbiddenException(
          'Only Super Admin can manage system roles',
        );
      }

      return;
    }

    // ----------------------------------------------------------
    // TENANT ROLE
    // ----------------------------------------------------------

    if (!role.tenantId) {
      throw new NotFoundException('Role not found');
    }

    await this.requireTenantPermission(
      userId,
      role.tenantId,
      'tenant.role.update',
    );
  }

  // ============================================================
  // CREATE TENANT ROLE
  // ============================================================

  async createTenantRole(
    requestingUserId: string,
    tenantId: string,
    dto: CreateRoleDto,
  ) {
    await this.requireTenantPermission(
      requestingUserId,
      tenantId,
      'tenant.role.create',
    );

    const name = dto.name.trim();
    const slug = dto.slug.trim().toLowerCase();
    const description = dto.description?.trim() || null;

    const existingRole = await this.prisma.role.findFirst({
      where: {
        tenantId,
        scope: 'TENANT',
        slug,
        isDeleted: false,
      },
    });

    if (existingRole) {
      throw new ConflictException(
        'A role with this slug already exists in this tenant',
      );
    }

    const role = await this.prisma.role.create({
      data: {
        name,
        slug,
        description,
        scope: 'TENANT',
        tenantId,
      },
    });

    // ----------------------------------------------------------
    // AUDIT
    // ----------------------------------------------------------

    await this.auditService.record({
      actorId: requestingUserId,
      tenantId,
      action: AuditAction.CREATE,
      resource: AuditResource.ROLE,
      resourceId: role.id,

      metadata: {
        roleName: role.name,
        roleSlug: role.slug,
      },
    });

    // ----------------------------------------------------------
    // AI INDEXING
    // ----------------------------------------------------------

    void this.aiIndexingService.indexTenant(tenantId).catch((error) => {
      console.error(
        `Failed to index tenant ${tenantId} after role creation`,
        error,
      );
    });

    return {
      message: 'Tenant role created successfully',
      role,
    };
  }

  // ============================================================
  // GET TENANT ROLES
  // ============================================================

  async findAllForTenant(requestingUserId: string, tenantId: string) {
    await this.requireTenantPermission(
      requestingUserId,
      tenantId,
      'tenant.role.read',
    );

    return this.prisma.role.findMany({
      where: {
        tenantId,
        scope: 'TENANT',
        isActive: true,
        isDeleted: false,
      },

      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  // ============================================================
  // GET SYSTEM ROLES
  // ============================================================

  async findAllSystemRoles(requestingUserId: string) {
    const superAdmin = await this.isSuperAdmin(requestingUserId);

    if (!superAdmin) {
      throw new ForbiddenException('Only Super Admin can access system roles');
    }

    return this.prisma.role.findMany({
      where: {
        scope: 'SYSTEM',
        tenantId: null,
        isActive: true,
        isDeleted: false,
      },

      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  // ============================================================
  // GET SINGLE ROLE
  // ============================================================

  async findOne(requestingUserId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        isActive: true,
        isDeleted: false,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    // ----------------------------------------------------------
    // SYSTEM ROLE
    // ----------------------------------------------------------

    if (role.scope === 'SYSTEM') {
      const superAdmin = await this.isSuperAdmin(requestingUserId);

      if (!superAdmin) {
        throw new ForbiddenException(
          'Only Super Admin can access system roles',
        );
      }

      return role;
    }

    // ----------------------------------------------------------
    // TENANT ROLE
    // ----------------------------------------------------------

    if (!role.tenantId) {
      throw new NotFoundException('Role not found');
    }

    await this.requireTenantPermission(
      requestingUserId,
      role.tenantId,
      'tenant.role.read',
    );

    return role;
  }

  // ============================================================
  // UPDATE TENANT ROLE
  // ============================================================

  async update(requestingUserId: string, roleId: string, dto: UpdateRoleDto) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        isActive: true,
        isDeleted: false,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    // ----------------------------------------------------------
    // SYSTEM ROLE PROTECTION
    // ----------------------------------------------------------

    if (role.scope !== 'TENANT') {
      throw new ConflictException(
        'System roles cannot be updated through the tenant role API',
      );
    }

    if (!role.tenantId) {
      throw new NotFoundException('Role not found');
    }

    // ----------------------------------------------------------
    // AUTHORIZATION
    // ----------------------------------------------------------

    await this.requireTenantPermission(
      requestingUserId,
      role.tenantId,
      'tenant.role.update',
    );

    // ----------------------------------------------------------
    // PROTECT BUILT-IN TENANT ADMIN ROLE
    // ----------------------------------------------------------

    if (role.slug === 'tenant-admin' && dto.slug !== undefined) {
      const newSlug = dto.slug.trim().toLowerCase();

      if (newSlug !== 'tenant-admin') {
        throw new ConflictException('The tenant-admin role cannot be renamed');
      }
    }

    // ----------------------------------------------------------
    // BUILD UPDATE DATA
    // ----------------------------------------------------------

    const data: {
      name?: string;
      slug?: string;
      description?: string | null;
    } = {};

    if (dto.name !== undefined) {
      const name = dto.name.trim();

      if (!name) {
        throw new ConflictException('Role name cannot be empty');
      }

      data.name = name;
    }

    if (dto.slug !== undefined) {
      const slug = dto.slug.trim().toLowerCase();

      if (!slug) {
        throw new ConflictException('Role slug cannot be empty');
      }

      data.slug = slug;
    }

    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }

    // ----------------------------------------------------------
    // CHECK SLUG CONFLICT
    // ----------------------------------------------------------

    if (data.slug) {
      const existingRole = await this.prisma.role.findFirst({
        where: {
          tenantId: role.tenantId,
          scope: 'TENANT',
          slug: data.slug,

          id: {
            not: roleId,
          },

          isDeleted: false,
        },
      });

      if (existingRole) {
        throw new ConflictException(
          'A role with this slug already exists in this tenant',
        );
      }
    }

    // ----------------------------------------------------------
    // UPDATE
    // ----------------------------------------------------------

    const updatedRole = await this.prisma.role.update({
      where: {
        id: roleId,
      },

      data,
    });

    // ----------------------------------------------------------
    // AUDIT
    // ----------------------------------------------------------

    await this.auditService.record({
      actorId: requestingUserId,
      tenantId: role.tenantId,
      action: AuditAction.UPDATE,
      resource: AuditResource.ROLE,
      resourceId: role.id,

      metadata: {
        before: {
          name: role.name,
          slug: role.slug,
          description: role.description,
        },

        after: {
          name: updatedRole.name,
          slug: updatedRole.slug,
          description: updatedRole.description,
        },
      },
    });

    // ----------------------------------------------------------
    // AI RE-INDEXING
    // ----------------------------------------------------------

    void this.aiIndexingService.indexTenant(role.tenantId).catch((error) => {
      console.error(
        `Failed to re-index tenant ${role.tenantId} after role update`,
        error,
      );
    });

    return {
      message: 'Role updated successfully',
      role: updatedRole,
    };
  }

  // ============================================================
  // DELETE TENANT ROLE
  // ============================================================

  async remove(requestingUserId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        isActive: true,
        isDeleted: false,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    // ----------------------------------------------------------
    // SYSTEM ROLE PROTECTION
    // ----------------------------------------------------------

    if (role.scope !== 'TENANT') {
      throw new ConflictException(
        'System roles cannot be deleted through the tenant role API',
      );
    }

    if (!role.tenantId) {
      throw new NotFoundException('Role not found');
    }

    // ----------------------------------------------------------
    // AUTHORIZATION
    // ----------------------------------------------------------

    await this.requireTenantPermission(
      requestingUserId,
      role.tenantId,
      'tenant.role.delete',
    );

    // ----------------------------------------------------------
    // PROTECT BUILT-IN TENANT ADMIN ROLE
    // ----------------------------------------------------------

    if (role.slug === 'tenant-admin') {
      throw new ConflictException('The tenant-admin role cannot be deleted');
    }

    // ----------------------------------------------------------
    // SOFT DELETE
    // ----------------------------------------------------------

    await this.prisma.role.update({
      where: {
        id: roleId,
      },

      data: {
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    // ----------------------------------------------------------
    // AUDIT
    // ----------------------------------------------------------

    await this.auditService.record({
      actorId: requestingUserId,
      tenantId: role.tenantId,
      action: AuditAction.DELETE,
      resource: AuditResource.ROLE,
      resourceId: role.id,

      metadata: {
        roleName: role.name,
        roleSlug: role.slug,
      },
    });

    // ----------------------------------------------------------
    // AI RE-INDEXING
    // ----------------------------------------------------------

    void this.aiIndexingService.indexTenant(role.tenantId).catch((error) => {
      console.error(
        `Failed to re-index tenant ${role.tenantId} after role deletion`,
        error,
      );
    });

    return {
      message: 'Role deleted successfully',
    };
  }

  // ============================================================
  // ASSIGN TENANT ROLE
  // ============================================================
  async assignTenantRole(
    requestingUserId: string,
    tenantId: string,
    userId: string,
    roleId: string,
  ) {
    // ----------------------------------------------------------
    // AUTHORIZATION
    // ----------------------------------------------------------

    await this.requireTenantPermission(
      requestingUserId,
      tenantId,
      'tenant.role.assign',
    );

    // ----------------------------------------------------------
    // TARGET MEMBERSHIP
    // ----------------------------------------------------------

    const targetMembership = await this.prisma.tenantMember.findFirst({
      where: {
        tenantId,
        userId,
        isActive: true,
        removedAt: null,
        tenant: {
          isActive: true,
          isDeleted: false,
        },
      },
      select: {
        id: true,
        tenantId: true,
        userId: true,
      },
    });

    if (!targetMembership) {
      throw new NotFoundException(
        'Target user is not an active member of this tenant',
      );
    }

    // ----------------------------------------------------------
    // ROLE
    // ----------------------------------------------------------

    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        tenantId,
        scope: 'TENANT',
        isActive: true,
        isDeleted: false,
      },
      select: {
        id: true,
        tenantId: true,
        scope: true,
        name: true,
        slug: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Tenant role not found');
    }

    // ----------------------------------------------------------
    // EXISTING ASSIGNMENT
    // ----------------------------------------------------------

    const existingAssignment = await this.prisma.tenantMemberRole.findUnique({
      where: {
        tenantMemberId_roleId: {
          tenantMemberId: targetMembership.id,
          roleId: role.id,
        },
      },
      select: {
        id: true,
        isActive: true,
        removedAt: true,
      },
    });

    if (existingAssignment?.isActive && !existingAssignment.removedAt) {
      throw new ConflictException('User already has this role');
    }

    // ----------------------------------------------------------
    // CREATE OR REACTIVATE
    // ----------------------------------------------------------

    const assignment = await this.prisma.tenantMemberRole.upsert({
      where: {
        tenantMemberId_roleId: {
          tenantMemberId: targetMembership.id,
          roleId: role.id,
        },
      },

      create: {
        tenantMemberId: targetMembership.id,
        roleId: role.id,
        assignedBy: requestingUserId,
        isActive: true,
        assignedAt: new Date(),
      },

      update: {
        isActive: true,
        removedAt: null,
        assignedAt: new Date(),
        assignedBy: requestingUserId,
      },

      include: {
        role: true,
      },
    });

    // ----------------------------------------------------------
    // AUDIT
    // ----------------------------------------------------------

    await this.auditService.record({
      actorId: requestingUserId,
      tenantId,
      action: AuditAction.ROLE_ASSIGNED,
      resource: AuditResource.USER,
      resourceId: userId,
      metadata: {
        roleId: role.id,
        roleName: role.name,
        roleSlug: role.slug,
        assignmentId: assignment.id,
      },
    });

    // ----------------------------------------------------------
    // RESPONSE
    // ----------------------------------------------------------

    return {
      message: 'Tenant role assigned successfully',
      assignment,
    };
  }

  // ============================================================
  // REMOVE TENANT ROLE
  // ============================================================

  async removeTenantRole(
    requestingUserId: string,
    tenantId: string,
    userId: string,
    roleId: string,
  ) {
    // ----------------------------------------------------------
    // AUTHORIZATION
    // ----------------------------------------------------------

    await this.requireTenantPermission(
      requestingUserId,
      tenantId,
      'tenant.role.remove',
    );

    // ----------------------------------------------------------
    // TARGET MEMBERSHIP
    // ----------------------------------------------------------

    const targetMembership = await this.prisma.tenantMember.findFirst({
      where: {
        tenantId,
        userId,
        isActive: true,
        removedAt: null,
        tenant: {
          isActive: true,
          isDeleted: false,
        },
      },
      select: {
        id: true,
        tenantId: true,
        userId: true,
      },
    });

    if (!targetMembership) {
      throw new NotFoundException(
        'Target user is not an active member of this tenant',
      );
    }

    // ----------------------------------------------------------
    // ROLE
    // ----------------------------------------------------------

    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        tenantId,
        scope: 'TENANT',
        isActive: true,
        isDeleted: false,
      },
      select: {
        id: true,
        tenantId: true,
        scope: true,
        name: true,
        slug: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Tenant role not found');
    }

    // ----------------------------------------------------------
    // PROTECT TENANT ADMIN
    // ----------------------------------------------------------

    if (role.slug === 'tenant-admin') {
      throw new ConflictException('The tenant-admin role cannot be removed');
    }

    // ----------------------------------------------------------
    // ASSIGNMENT
    // ----------------------------------------------------------

    const assignment = await this.prisma.tenantMemberRole.findUnique({
      where: {
        tenantMemberId_roleId: {
          tenantMemberId: targetMembership.id,
          roleId: role.id,
        },
      },
      select: {
        id: true,
        isActive: true,
        removedAt: true,
      },
    });

    if (!assignment || !assignment.isActive || assignment.removedAt) {
      throw new NotFoundException('User does not have this role');
    }

    // ----------------------------------------------------------
    // SOFT REMOVE
    // ----------------------------------------------------------

    const removedAt = new Date();

    await this.prisma.tenantMemberRole.update({
      where: {
        id: assignment.id,
      },
      data: {
        isActive: false,
        removedAt,
      },
    });

    // ----------------------------------------------------------
    // AUDIT
    // ----------------------------------------------------------

    await this.auditService.record({
      actorId: requestingUserId,
      tenantId,
      action: AuditAction.ROLE_REMOVED,
      resource: AuditResource.USER,
      resourceId: userId,
      metadata: {
        roleId: role.id,
        roleName: role.name,
        roleSlug: role.slug,
        assignmentId: assignment.id,
        removedAt: removedAt.toISOString(),
      },
    });

    // ----------------------------------------------------------
    // RESPONSE
    // ----------------------------------------------------------

    return {
      message: 'Tenant role removed successfully',
    };
  }

  // ============================================================
  // GET MEMBER ROLES
  // ============================================================

  async findTenantMemberRoles(
    requestingUserId: string,
    tenantId: string,
    userId: string,
  ) {
    await this.requireTenantPermission(
      requestingUserId,
      tenantId,
      'tenant.role.read',
    );

    const targetMembership = await this.prisma.tenantMember.findFirst({
      where: {
        tenantId,
        userId,
        isActive: true,
        removedAt: null,
      },
    });

    if (!targetMembership) {
      throw new NotFoundException('Tenant member not found');
    }

    return this.prisma.tenantMemberRole.findMany({
      where: {
        tenantMemberId: targetMembership.id,
        isActive: true,
        removedAt: null,

        role: {
          tenantId,
          scope: 'TENANT',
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

  // ============================================================
  // GET MEMBER EFFECTIVE PERMISSIONS
  // ============================================================

  async findTenantMemberPermissions(
    requestingUserId: string,
    tenantId: string,
    userId: string,
  ) {
    await this.requireTenantPermission(
      requestingUserId,
      tenantId,
      'tenant.role.read',
    );

    const targetMembership = await this.prisma.tenantMember.findFirst({
      where: {
        tenantId,
        userId,
        isActive: true,
        removedAt: null,
      },
    });

    if (!targetMembership) {
      throw new NotFoundException('Tenant member not found');
    }

    const assignments = await this.prisma.tenantMemberRole.findMany({
      where: {
        tenantMemberId: targetMembership.id,
        isActive: true,
        removedAt: null,

        role: {
          tenantId,
          scope: 'TENANT',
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
                removedAt: null,

                permission: {
                  isActive: true,
                  isDeleted: false,
                },
              },

              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    const permissions = new Map<
      string,
      {
        id: string;
        name: string;
        slug: string;
        description: string | null;
      }
    >();

    for (const assignment of assignments) {
      for (const rolePermission of assignment.role.permissions) {
        const permission = rolePermission.permission;

        permissions.set(permission.id, {
          id: permission.id,
          name: permission.name,
          slug: permission.slug,
          description: permission.description,
        });
      }
    }

    return {
      userId,
      tenantId,

      roles: assignments.map((assignment) => ({
        id: assignment.role.id,
        name: assignment.role.name,
        slug: assignment.role.slug,
      })),

      permissions: Array.from(permissions.values()),
    };
  }

  // ============================================================
  // GET ROLE PERMISSIONS
  // ============================================================

  async findRolePermissions(requestingUserId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        isActive: true,
        isDeleted: false,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    await this.authorizeRoleManagement(requestingUserId, role);

    return this.prisma.rolePermission.findMany({
      where: {
        roleId,
        isActive: true,
        removedAt: null,

        permission: {
          isActive: true,
          isDeleted: false,
        },
      },

      include: {
        permission: true,
      },

      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  // ============================================================
  // ASSIGN PERMISSION TO ROLE
  // ============================================================

  async assignPermissionToRole(
    requestingUserId: string,
    roleId: string,
    permissionId: string,
  ) {
    // ----------------------------------------------------------
    // ROLE
    // ----------------------------------------------------------

    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        isActive: true,
        isDeleted: false,
      },
      select: {
        id: true,
        tenantId: true,
        scope: true,
        name: true,
        slug: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    // ----------------------------------------------------------
    // AUTHORIZATION
    // ----------------------------------------------------------

    await this.authorizeRoleManagement(requestingUserId, role);

    // ----------------------------------------------------------
    // PERMISSION
    // ----------------------------------------------------------

    const permission = await this.prisma.permission.findFirst({
      where: {
        id: permissionId,
        isActive: true,
        isDeleted: false,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
      },
    });

    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    // ----------------------------------------------------------
    // EXISTING RELATIONSHIP
    // ----------------------------------------------------------

    const existing = await this.prisma.rolePermission.findFirst({
      where: {
        roleId: role.id,
        permissionId: permission.id,
      },
      select: {
        id: true,
        isActive: true,
        removedAt: true,
      },
    });

    if (existing?.isActive && !existing.removedAt) {
      throw new ConflictException(
        'Permission is already assigned to this role',
      );
    }

    // ----------------------------------------------------------
    // CREATE OR REACTIVATE
    // ----------------------------------------------------------

    const now = new Date();

    let rolePermission;

    if (existing) {
      rolePermission = await this.prisma.rolePermission.update({
        where: {
          id: existing.id,
        },
        data: {
          isActive: true,
          removedAt: null,
          assignedAt: now,
          assignedBy: requestingUserId,
        },
        include: {
          permission: true,
          role: true,
        },
      });
    } else {
      rolePermission = await this.prisma.rolePermission.create({
        data: {
          roleId: role.id,
          permissionId: permission.id,
          assignedBy: requestingUserId,
          isActive: true,
          assignedAt: now,
        },
        include: {
          permission: true,
          role: true,
        },
      });
    }

    // ----------------------------------------------------------
    // AUDIT
    // ----------------------------------------------------------

    await this.auditService.record({
      actorId: requestingUserId,
      tenantId: role.tenantId,
      action: AuditAction.PERMISSION_ASSIGNED,
      resource: AuditResource.ROLE,
      resourceId: role.id,
      metadata: {
        permissionId: permission.id,
        permissionName: permission.name,
        permissionSlug: permission.slug,
        roleId: role.id,
        roleName: role.name,
        roleSlug: role.slug,
        rolePermissionId: rolePermission.id,
      },
    });

    // ----------------------------------------------------------
    // AI RE-INDEXING
    // ----------------------------------------------------------
    //
    // The role document contains its permissions.
    // Since the permission list changed, regenerate the
    // tenant's AI documents/chunks.

    if (role.tenantId) {
      void this.aiIndexingService.indexTenant(role.tenantId).catch((error) => {
        this.logger.error(
          `Failed to re-index tenant ${role.tenantId} after assigning permission ${permission.slug}`,
          error instanceof Error ? error.stack : String(error),
        );
      });
    }

    // ----------------------------------------------------------
    // RESPONSE
    // ----------------------------------------------------------

    return {
      message: 'Permission assigned to role successfully',
      rolePermission,
    };
  }

  // ============================================================
  // REMOVE PERMISSION FROM ROLE
  // ============================================================

  async removePermissionFromRole(
    requestingUserId: string,
    roleId: string,
    permissionId: string,
  ) {
    // ----------------------------------------------------------
    // ROLE
    // ----------------------------------------------------------

    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        isActive: true,
        isDeleted: false,
      },
      select: {
        id: true,
        tenantId: true,
        scope: true,
        name: true,
        slug: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    // ----------------------------------------------------------
    // AUTHORIZATION
    // ----------------------------------------------------------

    await this.authorizeRoleManagement(requestingUserId, role);

    // ----------------------------------------------------------
    // PERMISSION
    // ----------------------------------------------------------

    const permission = await this.prisma.permission.findFirst({
      where: {
        id: permissionId,
        isActive: true,
        isDeleted: false,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
      },
    });

    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    // ----------------------------------------------------------
    // RELATIONSHIP
    // ----------------------------------------------------------

    const rolePermission = await this.prisma.rolePermission.findFirst({
      where: {
        roleId: role.id,
        permissionId: permission.id,
        isActive: true,
        removedAt: null,
      },
      select: {
        id: true,
        roleId: true,
        permissionId: true,
        isActive: true,
        removedAt: true,
      },
    });

    if (!rolePermission) {
      throw new NotFoundException('Permission is not assigned to this role');
    }

    // ----------------------------------------------------------
    // SOFT REMOVE
    // ----------------------------------------------------------

    const removedAt = new Date();

    await this.prisma.rolePermission.update({
      where: {
        id: rolePermission.id,
      },
      data: {
        isActive: false,
        removedAt,
      },
    });

    // ----------------------------------------------------------
    // AUDIT
    // ----------------------------------------------------------

    await this.auditService.record({
      actorId: requestingUserId,
      tenantId: role.tenantId,
      action: AuditAction.PERMISSION_REMOVED,
      resource: AuditResource.ROLE,
      resourceId: role.id,
      metadata: {
        permissionId: permission.id,
        permissionName: permission.name,
        permissionSlug: permission.slug,
        roleId: role.id,
        roleName: role.name,
        roleSlug: role.slug,
        rolePermissionId: rolePermission.id,
        removedAt: removedAt.toISOString(),
      },
    });

    // ----------------------------------------------------------
    // AI RE-INDEXING
    // ----------------------------------------------------------
    //
    // The permission was removed from the role.
    // Regenerate the tenant's AI index so the old permission
    // does not remain in semantic search.

    this.logger.log(
      `Re-indexing tenant ${role.tenantId} after removing permission ${permission.slug}`,
    );

    if (role.tenantId) {
      void this.aiIndexingService.indexTenant(role.tenantId).catch((error) => {
        this.logger.error(
          `Failed to re-index tenant ${role.tenantId} after removing permission ${permission.slug}`,
          error instanceof Error ? error.stack : String(error),
        );
      });
    }

    // ----------------------------------------------------------
    // RESPONSE
    // ----------------------------------------------------------

    return {
      message: 'Permission removed from role successfully',
    };
  }
}
