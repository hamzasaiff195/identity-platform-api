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
    const tenant = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,
        isActive: true,
        isDeleted: false,
      },

      include: {
        roles: {
          where: {
            isActive: true,
            isDeleted: false,
          },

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
    });

    if (!tenant) {
      throw new Error('Tenant not found');
    }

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

    // ----------------------------------------------------------
    // ROLE DOCUMENTS
    // ----------------------------------------------------------

    for (const role of tenant.roles) {
      const permissions = role.permissions.map((rp) => rp.permission.slug);

      const capabilities = this.buildRoleCapabilities(permissions);

      const content = `
Tenant: ${tenant.name}

Role: ${role.name}

Role slug: ${role.slug}

Role scope: ${role.scope}

Description:
${role.description ?? 'No description'}

Capabilities:
${capabilities.map((item) => `- ${item}`).join('\n')}

Permissions:
${permissions.length > 0 ? permissions.map((p) => `- ${p}`).join('\n') : '- No permissions assigned'}

Authorization information:
This role determines what actions a user can perform within the tenant.

Users with this role can perform the following actions:
${capabilities.map((item) => `- ${item}`).join('\n')}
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
  // ROLE CAPABILITIES
  // ==========================================================================

  private buildRoleCapabilities(permissions: string[]): string[] {
    const capabilities: string[] = [];

    if (permissions.includes('tenant.read')) {
      capabilities.push(
        'Read and view tenant information.',
        'Can read the tenant.',
        'Can view tenant details.',
      );
    }

    if (permissions.includes('tenant.update')) {
      capabilities.push(
        'Update tenant information and settings.',
        'Can update the tenant.',
      );
    }

    if (permissions.includes('tenant.member.add')) {
      capabilities.push(
        'Add users or members to the tenant.',
        'Can add members to the tenant.',
      );
    }

    if (permissions.includes('tenant.member.read')) {
      capabilities.push(
        'View and read tenant members.',
        'Can read tenant members.',
      );
    }

    if (permissions.includes('tenant.member.remove')) {
      capabilities.push(
        'Remove users or members from the tenant.',
        'Can remove members from the tenant.',
      );
    }

    return capabilities;
  }
}
