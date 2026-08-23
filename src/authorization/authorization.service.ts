import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  async isSuperAdmin(userId: string): Promise<boolean> {
    const assignment = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId,

        isActive: true,

        removedAt: null,

        role: {
          scope: 'SYSTEM',
          slug: 'super-admin',
          isActive: true,
          isDeleted: false,
          tenantId: null,
        },
      },

      select: {
        id: true,
      },
    });

    return !!assignment;
  }

  async hasSystemRole(userId: string, roleSlug: string): Promise<boolean> {
    const assignment = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId,

        isActive: true,

        removedAt: null,

        role: {
          scope: 'SYSTEM',
          slug: roleSlug,
          isActive: true,
          isDeleted: false,
          tenantId: null,
        },
      },

      select: {
        id: true,
      },
    });

    return !!assignment;
  }
}
