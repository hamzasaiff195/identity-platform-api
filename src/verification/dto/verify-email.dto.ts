import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyEmailDto {
  @ApiProperty({
    example: '7d4f3b2e8c9a1f...',
    description: 'The raw email verification token received by email.',
  })
  @IsString()
  token: string;
}
