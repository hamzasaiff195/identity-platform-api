import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';

@Injectable()
export class ChallengeTokenService {
  /**
   * Generates a cryptographically secure random token.
   *
   * 32 bytes = 256 bits of entropy.
   */
  generate(): string {
    return randomBytes(32).toString('hex');
  }

  /**
   * Hashes the token before storing it in the database.
   *
   * We use SHA-256 here because the token is already
   * cryptographically random and high entropy.
   */
  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
