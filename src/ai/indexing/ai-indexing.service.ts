import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { DocumentIndexerService } from '../documents/document-indexer.service';

@Injectable()
export class AiIndexingService {
  private readonly logger = new Logger(AiIndexingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documentIndexer: DocumentIndexerService,
  ) {}

  // ==========================================================================
  // INDEX TENANT
  // ==========================================================================

  async indexTenant(tenantId: string) {
    // ------------------------------------------------------------------------
    // TENANT
    // ------------------------------------------------------------------------

    const tenant = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,
        isActive: true,
        isDeleted: false,
      },
    });

    if (!tenant) {
      throw new Error('Tenant not found');
    }

    // ------------------------------------------------------------------------
    // ROLES
    //
    // Do NOT use tenant.roles.
    //
    // Role already contains tenantId, so query Role directly.
    // ------------------------------------------------------------------------

    const roles = await this.prisma.role.findMany({
      where: {
        tenantId: tenant.id,
        scope: 'TENANT',
        isActive: true,
        isDeleted: false,
      },

      include: {
        // Standard permissions
        permissions: {
          where: {
            isActive: true,
            removedAt: null,
          },

          include: {
            permission: true,
          },
        },

        // Resource-specific permissions
        roleResourcePermissions: {
          where: {
            tenantId: tenant.id,
            isActive: true,
            removedAt: null,
          },

          include: {
            permission: true,
          },
        },
      },

      orderBy: {
        createdAt: 'asc',
      },
    });

    let indexed = 0;

    // =========================================================================
    // TENANT DOCUMENT
    // =========================================================================

    const tenantContent = `
Tenant: ${tenant.name}

Tenant slug: ${tenant.slug}

This is a tenant in the multi-tenant platform.

Tenant description:
${tenant.description ?? 'No description available.'}

Legal name:
${tenant.legalName ?? 'No legal name available.'}

Contact email:
${tenant.contactEmail ?? 'No contact email available.'}

Contact phone:
${tenant.contactPhone ?? 'No contact phone available.'}

Website:
${tenant.websiteUrl ?? 'No website available.'}

Location:
${tenant.city ?? 'No city'}, ${tenant.state ?? 'No state'}, ${
      tenant.country ?? 'No country'
    }

Timezone:
${tenant.timezone ?? 'No timezone available.'}
`.trim();

    await this.documentIndexer.indexDocument({
      tenantId: tenant.id,

      sourceType: 'TENANT',

      sourceId: tenant.id,

      content: tenantContent,

      metadata: {
        type: 'TENANT',

        tenantId: tenant.id,

        tenantName: tenant.name,

        tenantSlug: tenant.slug,
      },
    });

    indexed++;

    // =========================================================================
    // ROLE DOCUMENTS
    // =========================================================================

    for (const role of roles) {
      // -----------------------------------------------------------------------
      // STANDARD PERMISSIONS
      // -----------------------------------------------------------------------

      const permissions = role.permissions.map(
        (rolePermission) => rolePermission.permission.slug,
      );

      // -----------------------------------------------------------------------
      // RESOURCE-SPECIFIC PERMISSIONS
      // -----------------------------------------------------------------------

      const resourcePermissions = role.roleResourcePermissions.map(
        (roleResourcePermission) => ({
          permission: roleResourcePermission.permission.slug,
          resourceType: roleResourcePermission.resourceType,
          resourceId: roleResourcePermission.resourceId,
          metadata: roleResourcePermission.metadata ?? null,
        }),
      );

      // -----------------------------------------------------------------------
      // HUMAN-READABLE CAPABILITIES
      // -----------------------------------------------------------------------

      const capabilities = this.buildRoleCapabilities(permissions);

      const resourceCapabilities =
        this.buildResourceCapabilities(resourcePermissions);

      // -----------------------------------------------------------------------
      // ROLE DOCUMENT
      // -----------------------------------------------------------------------

      const content = `
Tenant: ${tenant.name}

Role: ${role.name}

Role slug: ${role.slug}

Role scope: ${role.scope}

Description:
${role.description ?? 'No description'}

Capabilities:
${
  capabilities.length > 0
    ? capabilities.map((item) => `- ${item}`).join('\n')
    : '- No standard permissions assigned'
}

Permissions:
${
  permissions.length > 0
    ? permissions.map((permission) => `- ${permission}`).join('\n')
    : '- No permissions assigned'
}

Resource-specific permissions:
${
  resourceCapabilities.length > 0
    ? resourceCapabilities.map((item) => `- ${item}`).join('\n')
    : '- No resource-specific permissions assigned'
}

Authorization information:

This role determines what actions a user can perform within the tenant.

Users with this role can perform the following standard actions:
${
  capabilities.length > 0
    ? capabilities.map((item) => `- ${item}`).join('\n')
    : '- No standard actions'
}

Users with this role can perform the following resource-specific actions:
${
  resourceCapabilities.length > 0
    ? resourceCapabilities.map((item) => `- ${item}`).join('\n')
    : '- No resource-specific actions'
}
`.trim();

      await this.documentIndexer.indexDocument({
        tenantId: tenant.id,

        sourceType: 'ROLE',

        sourceId: role.id,

        content,

        metadata: {
          type: 'ROLE',

          roleId: role.id,

          roleName: role.name,

          roleSlug: role.slug,

          roleScope: role.scope,

          tenantId: tenant.id,

          tenantName: tenant.name,

          description: role.description ?? 'No description',

          permissions,

          capabilities,

          resourcePermissions,

          resourceCapabilities,
        },
      });

      indexed++;
    }

    this.logger.log(`Indexed tenant ${tenant.id}: ${indexed} AI documents`);

    return {
      tenantId: tenant.id,

      indexed,
    };
  }

  // ==========================================================================
  // INDEX ALL TENANTS
  // ==========================================================================

  async indexAllTenants() {
    const tenants = await this.prisma.tenant.findMany({
      where: {
        isActive: true,
        isDeleted: false,
      },

      select: {
        id: true,
      },
    });

    let total = 0;

    for (const tenant of tenants) {
      const result = await this.indexTenant(tenant.id);

      total += result.indexed;
    }

    return {
      tenants: tenants.length,

      indexed: total,
    };
  }

  // ==========================================================================
  // STANDARD ROLE CAPABILITIES
  // ==========================================================================

  private buildRoleCapabilities(permissions: string[]): string[] {
    const capabilities: string[] = [];

    const capabilityMap: Record<string, string[]> = {
      'tenant.read': [
        'Read and view tenant information.',
        'Can read the tenant.',
        'Can view tenant details.',
      ],

      'tenant.update': [
        'Update tenant information and settings.',
        'Can update the tenant.',
      ],

      'tenant.member.add': [
        'Add users or members to the tenant.',
        'Can add members to the tenant.',
      ],

      'tenant.member.read': [
        'View and read tenant members.',
        'Can read tenant members.',
      ],

      'tenant.member.remove': [
        'Remove users or members from the tenant.',
        'Can remove members from the tenant.',
      ],

      'tenant.role.create': [
        'Create tenant roles.',
        'Can create roles within the tenant.',
      ],

      'tenant.role.read': [
        'View tenant roles.',
        'Can read roles within the tenant.',
      ],

      'tenant.role.update': [
        'Update tenant roles.',
        'Can modify roles within the tenant.',
      ],

      'tenant.role.delete': [
        'Delete tenant roles.',
        'Can delete roles within the tenant.',
      ],

      'tenant.role.assign': [
        'Assign tenant roles to members.',
        'Can assign roles to tenant members.',
      ],

      'tenant.role.remove': [
        'Remove tenant roles from members.',
        'Can remove roles from tenant members.',
      ],
    };

    for (const permission of permissions) {
      const descriptions = capabilityMap[permission];

      if (descriptions) {
        capabilities.push(...descriptions);
      }
    }

    return [...new Set(capabilities)];
  }

  // ==========================================================================
  // RESOURCE-SCOPED CAPABILITIES
  // ==========================================================================

  private buildResourceCapabilities(
    resourcePermissions: Array<{
      permission: string;
      resourceType: string;
      resourceId: string;
      metadata: unknown;
    }>,
  ): string[] {
    return resourcePermissions.map(
      ({ permission, resourceType, resourceId }) =>
        `Can perform ${permission} on ${resourceType} resource ${resourceId}.`,
    );
  }
}
