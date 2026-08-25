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

    // ----------------------------------------------------------
    // TENANT DOCUMENT
    // ----------------------------------------------------------

    const tenantContent = `
Tenant: ${tenant.name}

Tenant slug: ${tenant.slug}

Description:
${tenant.description ?? 'No description'}

Legal name:
${tenant.legalName ?? 'No legal name'}

Contact email:
${tenant.contactEmail ?? 'No contact email'}

Contact phone:
${tenant.contactPhone ?? 'No contact phone'}

Website:
${tenant.websiteUrl ?? 'No website'}

Country:
${tenant.country ?? 'No country'}

State:
${tenant.state ?? 'No state'}

City:
${tenant.city ?? 'No city'}

Timezone:
${tenant.timezone ?? 'No timezone'}
`.trim();

    await this.documentIndexer.indexDocument({
      tenantId: tenant.id,
      sourceType: 'TENANT',
      sourceId: tenant.id,
      content: tenantContent,
      metadata: {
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
      const permissions = role.permissions
        .map((rp) => rp.permission.slug)
        .join(', ');

      const content = `
Tenant: ${tenant.name}

Role: ${role.name}

Role slug: ${role.slug}

Role scope: ${role.scope}

Description:
${role.description ?? 'No description'}

Permissions:
${permissions || 'No permissions assigned'}
`.trim();

      await this.documentIndexer.indexDocument({
        tenantId: tenant.id,
        sourceType: 'ROLE',
        sourceId: role.id,
        content,
        metadata: {
          tenantId: tenant.id,
          roleId: role.id,
          roleName: role.name,
          roleSlug: role.slug,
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
}
