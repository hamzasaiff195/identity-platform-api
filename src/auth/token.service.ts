import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';

import { JwtService } from '@nestjs/jwt';

@Injectable()
export class TokenService {
  constructor(private readonly jwtService: JwtService) {}

  async generateAccessToken(
    userId: string,
    sessionId: string,
  ): Promise<string> {
    return this.jwtService.signAsync({
      sub: userId,
      sessionId,
    });
  }

  /**
   * Refresh token format:
   *
   * <sessionId>.<randomSecret>
   *
   * The session ID is not a secret.
   * The random secret is the credential.
   *
   * This allows us to locate the session directly
   * without scanning every session and running Argon2
   * against every stored hash.
   */
  generateRefreshToken(sessionId: string): string {
    const secret = randomBytes(64).toString('hex');

    return `${sessionId}.${secret}`;
  }

  extractSessionId(refreshToken: string): string | null {
    const separatorIndex = refreshToken.indexOf('.');

    if (separatorIndex <= 0) {
      return null;
    }

    return refreshToken.slice(0, separatorIndex);
  }

  getRefreshTokenExpiry(): Date {
    return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  }
}
