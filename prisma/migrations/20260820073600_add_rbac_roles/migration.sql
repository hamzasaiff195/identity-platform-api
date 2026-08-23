-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('SYSTEM', 'TENANT');

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "scope" "RoleScope" NOT NULL,
    "tenant_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_role_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMP(3),
    "assigned_by" UUID,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_role_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_member_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_member_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMP(3),
    "assigned_by" UUID,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_member_roles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "roles_scope_idx" ON "roles"("scope");

-- CreateIndex
CREATE INDEX "roles_tenant_id_idx" ON "roles"("tenant_id");

-- CreateIndex
CREATE INDEX "roles_tenant_id_scope_idx" ON "roles"("tenant_id", "scope");

-- CreateIndex
CREATE INDEX "roles_is_active_idx" ON "roles"("is_active");

-- CreateIndex
CREATE INDEX "roles_is_deleted_idx" ON "roles"("is_deleted");

-- CreateIndex
CREATE UNIQUE INDEX "roles_scope_slug_tenant_id_key" ON "roles"("scope", "slug", "tenant_id");

-- CreateIndex
CREATE INDEX "system_role_users_user_id_idx" ON "system_role_users"("user_id");

-- CreateIndex
CREATE INDEX "system_role_users_role_id_idx" ON "system_role_users"("role_id");

-- CreateIndex
CREATE INDEX "system_role_users_user_id_is_active_idx" ON "system_role_users"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "system_role_users_role_id_is_active_idx" ON "system_role_users"("role_id", "is_active");

-- CreateIndex
CREATE INDEX "system_role_users_assigned_by_idx" ON "system_role_users"("assigned_by");

-- CreateIndex
CREATE UNIQUE INDEX "system_role_users_user_id_role_id_key" ON "system_role_users"("user_id", "role_id");

-- CreateIndex
CREATE INDEX "tenant_member_roles_tenant_member_id_idx" ON "tenant_member_roles"("tenant_member_id");

-- CreateIndex
CREATE INDEX "tenant_member_roles_role_id_idx" ON "tenant_member_roles"("role_id");

-- CreateIndex
CREATE INDEX "tenant_member_roles_tenant_member_id_is_active_idx" ON "tenant_member_roles"("tenant_member_id", "is_active");

-- CreateIndex
CREATE INDEX "tenant_member_roles_role_id_is_active_idx" ON "tenant_member_roles"("role_id", "is_active");

-- CreateIndex
CREATE INDEX "tenant_member_roles_assigned_by_idx" ON "tenant_member_roles"("assigned_by");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_member_roles_tenant_member_id_role_id_key" ON "tenant_member_roles"("tenant_member_id", "role_id");

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_role_users" ADD CONSTRAINT "system_role_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_role_users" ADD CONSTRAINT "system_role_users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_role_users" ADD CONSTRAINT "system_role_users_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_member_roles" ADD CONSTRAINT "tenant_member_roles_tenant_member_id_fkey" FOREIGN KEY ("tenant_member_id") REFERENCES "tenant_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_member_roles" ADD CONSTRAINT "tenant_member_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_member_roles" ADD CONSTRAINT "tenant_member_roles_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
