-- CreateTable
CREATE TABLE "role_resource_permissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMP(3),
    "assigned_by" UUID,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "role_resource_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "role_resource_permissions_tenant_id_resource_type_resource__idx" ON "role_resource_permissions"("tenant_id", "resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "role_resource_permissions_role_id_resource_type_resource_id_idx" ON "role_resource_permissions"("role_id", "resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "role_resource_permissions_permission_id_resource_type_resou_idx" ON "role_resource_permissions"("permission_id", "resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "role_resource_permissions_assigned_by_idx" ON "role_resource_permissions"("assigned_by");

-- CreateIndex
CREATE UNIQUE INDEX "role_resource_permissions_tenant_id_role_id_permission_id_r_key" ON "role_resource_permissions"("tenant_id", "role_id", "permission_id", "resource_type", "resource_id");

-- AddForeignKey
ALTER TABLE "role_resource_permissions" ADD CONSTRAINT "role_resource_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_resource_permissions" ADD CONSTRAINT "role_resource_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_resource_permissions" ADD CONSTRAINT "role_resource_permissions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_resource_permissions" ADD CONSTRAINT "role_resource_permissions_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
