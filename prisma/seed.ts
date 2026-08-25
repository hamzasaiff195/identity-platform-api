import 'dotenv/config';

import { AuthProvider, PrismaClient } from '@prisma/client';

import { PrismaPg } from '@prisma/adapter-pg';

import argon2 from 'argon2';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is not configured');
}

const adapter = new PrismaPg({
  connectionString: databaseUrl,
});

const prisma = new PrismaClient({
  adapter,
});

// =========================================================
// PERMISSIONS
// =========================================================

const permissions = [
  {
    name: 'Read Tenant',
    slug: 'tenant.read',
    description: 'View tenant information',
  },
  {
    name: 'Update Tenant',
    slug: 'tenant.update',
    description: 'Update tenant information',
  },
  {
    name: 'Read Tenant Members',
    slug: 'tenant.member.read',
    description: 'View tenant members',
  },
  {
    name: 'Add Tenant Member',
    slug: 'tenant.member.add',
    description: 'Add users to a tenant',
  },
  {
    name: 'Remove Tenant Member',
    slug: 'tenant.member.remove',
    description: 'Remove users from a tenant',
  },
  {
    name: 'Read Tenant Roles',
    slug: 'tenant.role.read',
    description: 'View tenant roles',
  },
  {
    name: 'Create Tenant Role',
    slug: 'tenant.role.create',
    description: 'Create tenant roles',
  },
  {
    name: 'Update Tenant Role',
    slug: 'tenant.role.update',
    description: 'Update tenant roles',
  },
  {
    name: 'Delete Tenant Role',
    slug: 'tenant.role.delete',
    description: 'Delete tenant roles',
  },
  {
    name: 'Assign Tenant Role',
    slug: 'tenant.role.assign',
    description: 'Assign tenant roles to members',
  },
  {
    name: 'Remove Tenant Role',
    slug: 'tenant.role.remove',
    description: 'Remove tenant roles from members',
  },
];

// =========================================================
// MAIN
// =========================================================

async function main() {
  console.log('----------------------------------------');
  console.log('Starting database seed...');
  console.log('----------------------------------------');

  // =======================================================
  // PERMISSIONS
  // =======================================================

  console.log('');
  console.log('Seeding permissions...');

  const permissionMap = new Map<string, string>();

  for (const permission of permissions) {
    const record = await prisma.permission.upsert({
      where: {
        slug: permission.slug,
      },

      update: {
        name: permission.name,
        description: permission.description,
        isActive: true,
        isDeleted: false,
        deletedAt: null,
      },

      create: {
        name: permission.name,
        slug: permission.slug,
        description: permission.description,
      },
    });

    permissionMap.set(record.slug, record.id);
  }

  console.log(`Seeded ${permissionMap.size} permissions.`);

  // =======================================================
  // SUPER ADMIN ROLE
  // =======================================================

  console.log('');
  console.log('Seeding Super Admin role...');

  const existingSuperAdminRole = await prisma.role.findFirst({
    where: {
      slug: 'super-admin',
      scope: 'SYSTEM',
      tenantId: null,
    },
  });

  const superAdminRole = existingSuperAdminRole
    ? await prisma.role.update({
        where: {
          id: existingSuperAdminRole.id,
        },

        data: {
          name: 'Super Admin',
          description: 'Full system-wide administrative access',
          scope: 'SYSTEM',
          isActive: true,
          isDeleted: false,
          deletedAt: null,
        },
      })
    : await prisma.role.create({
        data: {
          name: 'Super Admin',
          slug: 'super-admin',
          description: 'Full system-wide administrative access',
          scope: 'SYSTEM',
          isActive: true,
          isDeleted: false,
        },
      });

  // =======================================================
  // SUPER ADMIN PERMISSIONS
  // =======================================================

  await prisma.rolePermission.deleteMany({
    where: {
      roleId: superAdminRole.id,
    },
  });

  await prisma.rolePermission.createMany({
    data: permissions.map((permission) => {
      const permissionId = permissionMap.get(permission.slug);

      if (!permissionId) {
        throw new Error(
          `Permission not found in permission map: ${permission.slug}`,
        );
      }

      return {
        roleId: superAdminRole.id,
        permissionId,
      };
    }),
  });

  console.log('Super Admin permissions assigned.');

  // =======================================================
  // TENANT ADMIN ROLE
  // =======================================================

  console.log('');
  console.log('Seeding Tenant Admin role...');

  const existingTenantAdminRole = await prisma.role.findFirst({
    where: {
      slug: 'tenant-admin',
      scope: 'TENANT',
      tenantId: null,
    },
  });

  const tenantAdminRole = existingTenantAdminRole
    ? await prisma.role.update({
        where: {
          id: existingTenantAdminRole.id,
        },

        data: {
          name: 'Tenant Admin',
          description: 'Full administrative access within a tenant',
          scope: 'TENANT',
          isActive: true,
          isDeleted: false,
          deletedAt: null,
        },
      })
    : await prisma.role.create({
        data: {
          name: 'Tenant Admin',
          slug: 'tenant-admin',
          description: 'Full administrative access within a tenant',
          scope: 'TENANT',
          isActive: true,
          isDeleted: false,
        },
      });

  await prisma.rolePermission.deleteMany({
    where: {
      roleId: tenantAdminRole.id,
    },
  });

  await prisma.rolePermission.createMany({
    data: permissions.map((permission) => {
      const permissionId = permissionMap.get(permission.slug);

      if (!permissionId) {
        throw new Error(
          `Permission not found in permission map: ${permission.slug}`,
        );
      }

      return {
        roleId: tenantAdminRole.id,
        permissionId,
      };
    }),
  });

  console.log('Tenant Admin permissions assigned.');

  // =======================================================
  // TENANT MANAGER ROLE
  // =======================================================

  console.log('');
  console.log('Seeding Tenant Manager role...');

  const existingTenantManagerRole = await prisma.role.findFirst({
    where: {
      slug: 'tenant-manager',
      scope: 'TENANT',
      tenantId: null,
    },
  });

  const tenantManagerRole = existingTenantManagerRole
    ? await prisma.role.update({
        where: {
          id: existingTenantManagerRole.id,
        },

        data: {
          name: 'Tenant Manager',
          description: 'Management access within a tenant',
          scope: 'TENANT',
          isActive: true,
          isDeleted: false,
          deletedAt: null,
        },
      })
    : await prisma.role.create({
        data: {
          name: 'Tenant Manager',
          slug: 'tenant-manager',
          description: 'Management access within a tenant',
          scope: 'TENANT',
          isActive: true,
          isDeleted: false,
        },
      });

  const tenantManagerPermissions = [
    'tenant.read',
    'tenant.member.read',
    'tenant.member.add',
    'tenant.role.read',
    'tenant.role.assign',
    'tenant.role.remove',
  ];

  await prisma.rolePermission.deleteMany({
    where: {
      roleId: tenantManagerRole.id,
    },
  });

  await prisma.rolePermission.createMany({
    data: tenantManagerPermissions.map((slug) => {
      const permissionId = permissionMap.get(slug);

      if (!permissionId) {
        throw new Error(`Permission not found: ${slug}`);
      }

      return {
        roleId: tenantManagerRole.id,
        permissionId,
      };
    }),
  });

  console.log('Tenant Manager permissions assigned.');

  // =======================================================
  // TENANT VIEWER ROLE
  // =======================================================

  console.log('');
  console.log('Seeding Tenant Viewer role...');

  const existingTenantViewerRole = await prisma.role.findFirst({
    where: {
      slug: 'tenant-viewer',
      scope: 'TENANT',
      tenantId: null,
    },
  });

  const tenantViewerRole = existingTenantViewerRole
    ? await prisma.role.update({
        where: {
          id: existingTenantViewerRole.id,
        },

        data: {
          name: 'Tenant Viewer',
          description: 'Read-only tenant access',
          scope: 'TENANT',
          isActive: true,
          isDeleted: false,
          deletedAt: null,
        },
      })
    : await prisma.role.create({
        data: {
          name: 'Tenant Viewer',
          slug: 'tenant-viewer',
          description: 'Read-only tenant access',
          scope: 'TENANT',
          isActive: true,
          isDeleted: false,
        },
      });

  const tenantViewerPermissions = [
    'tenant.read',
    'tenant.member.read',
    'tenant.role.read',
  ];

  await prisma.rolePermission.deleteMany({
    where: {
      roleId: tenantViewerRole.id,
    },
  });

  await prisma.rolePermission.createMany({
    data: tenantViewerPermissions.map((slug) => {
      const permissionId = permissionMap.get(slug);

      if (!permissionId) {
        throw new Error(`Permission not found: ${slug}`);
      }

      return {
        roleId: tenantViewerRole.id,
        permissionId,
      };
    }),
  });

  console.log('Tenant Viewer permissions assigned.');

  // =======================================================
  // SUPER ADMIN USER BOOTSTRAP
  // =======================================================

  console.log('');
  console.log('----------------------------------------');
  console.log('Bootstrapping Super Admin user...');
  console.log('----------------------------------------');

  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();

  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD;

  if (!superAdminEmail) {
    throw new Error('SUPER_ADMIN_EMAIL is not configured');
  }

  if (!superAdminPassword) {
    throw new Error('SUPER_ADMIN_PASSWORD is not configured');
  }

  console.log(`Super Admin email: ${superAdminEmail}`);

  let superAdminUser = await prisma.user.findUnique({
    where: {
      email: superAdminEmail,
    },
  });

  // =======================================================
  // CREATE USER
  // =======================================================

  if (!superAdminUser) {
    console.log('Super Admin user does not exist. Creating...');

    const passwordHash = await argon2.hash(superAdminPassword);

    superAdminUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: superAdminEmail,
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

      return user;
    });

    console.log(`Super Admin user created: ${superAdminUser.id}`);
  } else {
    console.log(`Super Admin user already exists: ${superAdminUser.id}`);
  }

  // =======================================================
  // ENSURE PASSWORD AUTH IDENTITY
  // =======================================================

  const passwordIdentity = await prisma.authIdentity.findFirst({
    where: {
      userId: superAdminUser.id,
      provider: AuthProvider.PASSWORD,
    },
  });

  if (!passwordIdentity) {
    await prisma.authIdentity.create({
      data: {
        userId: superAdminUser.id,
        provider: AuthProvider.PASSWORD,
        providerUserId: superAdminUser.id,
      },
    });

    console.log('PASSWORD AuthIdentity created.');
  } else {
    console.log('PASSWORD AuthIdentity already exists.');
  }

  // =======================================================
  // ASSIGN SUPER ADMIN ROLE
  // =======================================================

  const existingAssignment = await prisma.systemRoleUser.findUnique({
    where: {
      userId_roleId: {
        userId: superAdminUser.id,
        roleId: superAdminRole.id,
      },
    },
  });

  if (existingAssignment) {
    await prisma.systemRoleUser.update({
      where: {
        id: existingAssignment.id,
      },

      data: {
        isActive: true,
        removedAt: null,
      },
    });

    console.log('Super Admin role assignment verified.');
  } else {
    await prisma.systemRoleUser.create({
      data: {
        userId: superAdminUser.id,
        roleId: superAdminRole.id,
        isActive: true,
        removedAt: null,
      },
    });

    console.log('Super Admin role assigned.');
  }

  // =======================================================
  // SUMMARY
  // =======================================================

  console.log('');
  console.log('----------------------------------------');
  console.log('Seeding completed successfully.');
  console.log('----------------------------------------');

  console.log(`Permissions: ${permissionMap.size}`);
  console.log(`Super Admin User: ${superAdminUser.email}`);
  console.log(`Super Admin User ID: ${superAdminUser.id}`);
  console.log(`Super Admin Role: ${superAdminRole.id}`);
  console.log(`Tenant Admin: ${tenantAdminRole.id}`);
  console.log(`Tenant Manager: ${tenantManagerRole.id}`);
  console.log(`Tenant Viewer: ${tenantViewerRole.id}`);

  console.log('----------------------------------------');
}

main()
  .catch((error) => {
    console.error('');
    console.error('Seeding failed:');
    console.error(error);

    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
