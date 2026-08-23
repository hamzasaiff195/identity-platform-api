import { Injectable, NotFoundException } from '@nestjs/common';

import { AuditAction, AuditResource, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { AuditLogQueryDto } from './dto/audit-log-query.dto';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  // ============================================================
  // RECORD AUDIT LOG
  // ============================================================

  async record(params: {
    actorId?: string | null;
    tenantId?: string | null;
    action: AuditAction;
    resource: AuditResource;
    resourceId?: string | null;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
    userAgent?: string | null;
  }) {
    return this.prisma.auditLog.create({
      data: {
        actorId: params.actorId ?? null,
        tenantId: params.tenantId ?? null,
        action: params.action,
        resource: params.resource,
        resourceId: params.resourceId ?? null,

        metadata: params.metadata
          ? (params.metadata as Prisma.InputJsonValue)
          : undefined,

        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
      },
    });
  }

  // ============================================================
  // GET SINGLE AUDIT LOG
  // ============================================================

  async findOne(id: string) {
    const auditLog = await this.prisma.auditLog.findUnique({
      where: {
        id,
      },

      include: {
        actor: {
          select: {
            id: true,
            email: true,
          },
        },

        tenant: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!auditLog) {
      throw new NotFoundException('Audit log not found');
    }

    return auditLog;
  }

  // ============================================================
  // BUILD WHERE
  // ============================================================

  private buildWhere(query: AuditLogQueryDto): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};

    if (query.actorId) {
      where.actorId = query.actorId;
    }

    if (query.tenantId) {
      where.tenantId = query.tenantId;
    }

    if (query.resourceId) {
      where.resourceId = query.resourceId;
    }

    if (query.action) {
      where.action = query.action;
    }

    if (query.resource) {
      where.resource = query.resource;
    }

    if (query.from) {
      where.createdAt = {
        ...(where.createdAt as Prisma.DateTimeFilter | undefined),
        gte: new Date(query.from),
      };
    }

    if (query.to) {
      where.createdAt = {
        ...(where.createdAt as Prisma.DateTimeFilter | undefined),
        lte: new Date(query.to),
      };
    }

    return where;
  }

  // ============================================================
  // GET AUDIT LOGS
  // ============================================================

  async findAll(query: AuditLogQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const skip = (page - 1) * limit;

    const where = this.buildWhere(query);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,

        include: {
          actor: {
            select: {
              id: true,
              email: true,
            },
          },

          tenant: {
            select: {
              id: true,
              name: true,
            },
          },
        },

        orderBy: {
          createdAt: 'desc',
        },

        skip,
        take: limit,
      }),

      this.prisma.auditLog.count({
        where,
      }),
    ]);

    return {
      items,

      pagination: {
        page,
        limit,
        total,

        totalPages: Math.ceil(total / limit),

        hasNextPage: page * limit < total,

        hasPreviousPage: page > 1,
      },
    };
  }

  // ============================================================
  // TENANT AUDIT LOGS
  // ============================================================

  async findAllForTenant(tenantId: string, query: AuditLogQueryDto) {
    const where = this.buildWhere({
      ...query,
      tenantId,
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const skip = (page - 1) * limit;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,

        include: {
          actor: {
            select: {
              id: true,
              email: true,
            },
          },

          tenant: {
            select: {
              id: true,
              name: true,
            },
          },
        },

        orderBy: {
          createdAt: 'desc',
        },

        skip,
        take: limit,
      }),

      this.prisma.auditLog.count({
        where,
      }),
    ]);

    return {
      items,

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    };
  }

  // ============================================================
  // ACTOR AUDIT LOGS
  // ============================================================

  async findAllForActor(actorId: string, query: AuditLogQueryDto) {
    return this.findAll({
      ...query,
      actorId,
    });
  }

  // ============================================================
  // RESOURCE AUDIT LOGS
  // ============================================================

  async findForResource(
    resource: AuditResource,
    resourceId: string,
    query: AuditLogQueryDto,
  ) {
    return this.findAll({
      ...query,
      resource,
      resourceId,
    });
  }
}
