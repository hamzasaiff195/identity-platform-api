import { IsUUID } from 'class-validator';

export class AssignTenantRoleDto {
  @IsUUID()
  roleId: string;
}
