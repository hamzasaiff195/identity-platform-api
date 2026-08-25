-- CreateIndex
CREATE INDEX "rrp_tenant_resource_permission_active_idx" ON "role_resource_permissions"("tenant_id", "resource_type", "resource_id", "permission_id", "is_active");

-- RenameIndex
ALTER INDEX "role_resource_permissions_assigned_by_idx" RENAME TO "rrp_assigned_by_idx";

-- RenameIndex
ALTER INDEX "role_resource_permissions_permission_id_resource_type_resou_idx" RENAME TO "rrp_permission_resource_idx";

-- RenameIndex
ALTER INDEX "role_resource_permissions_role_id_resource_type_resource_id_idx" RENAME TO "rrp_role_resource_idx";

-- RenameIndex
ALTER INDEX "role_resource_permissions_tenant_id_resource_type_resource__idx" RENAME TO "rrp_tenant_resource_idx";
