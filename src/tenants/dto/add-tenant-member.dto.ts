import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AddTenantMemberDto {
  @ApiProperty({
    example: '24e924f6-1886-47bc-9255-56c673444589',
    description: 'UUID of the user to add to the tenant',
  })
  @IsUUID()
  userId: string;
}
