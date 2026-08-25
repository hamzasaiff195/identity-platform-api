import { ApiProperty } from '@nestjs/swagger';

import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class RemoveResourcePermissionDto {
  @ApiProperty({
    description: 'The UUID of the role to remove the permission from',

    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  roleId: string;

  @ApiProperty({
    description: 'The UUID of the permission to revoke',

    example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  })
  @IsUUID()
  permissionId: string;

  @ApiProperty({
    description: 'The entity type of the resource',

    example: 'Project',
  })
  @IsString()
  @IsNotEmpty()
  resourceType: string;

  @ApiProperty({
    description: 'The unique identifier of the target resource',

    example: 'proj_01gh',
  })
  @IsString()
  @IsNotEmpty()
  resourceId: string;
}
