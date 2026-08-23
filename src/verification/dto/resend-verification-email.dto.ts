import { IsEmail } from 'class-validator';

import { ApiProperty } from '@nestjs/swagger';

export class ResendEmailVerificationDto {
  @ApiProperty({
    example: 'hamza@example.com',
    description:
      'Email address for which a new verification email should be sent.',
  })
  @IsEmail()
  email: string;
}
