import { SetMetadata } from '@nestjs/common';

export const SYSTEM_ROLE_KEY = 'system_role';
export const SYSTEM_ROLE_KEYS = 'system_roles';

export const RequireSystemRole = (role: string) =>
  SetMetadata(SYSTEM_ROLE_KEY, role);

export const RequireSystemRoles = (...roles: string[]) =>
  SetMetadata(SYSTEM_ROLE_KEYS, roles);
