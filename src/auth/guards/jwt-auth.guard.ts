import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../prisma/prisma.service';

import type { AuthenticatedRequest } from '../types/authenticated-request';

type AccessTokenPayload = {
  sub: string;
  sessionId: string;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwtSecret: string;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.jwtSecret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const authorization = request.headers.authorization;

    /*
     * --------------------------------------------------
     * 1. Authorization header
     * --------------------------------------------------
     */

    if (!authorization) {
      throw new UnauthorizedException('Authorization header is missing');
    }

    /*
     * Expected:
     *
     * Authorization: Bearer <access-token>
     */

    const [type, token] = authorization.trim().split(/\s+/);

    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('Invalid authorization header');
    }

    try {
      /*
       * --------------------------------------------------
       * 2. Verify JWT
       * --------------------------------------------------
       *
       * Explicitly provide the secret.
       *
       * This is important because JwtAuthGuard can be
       * instantiated from different NestJS module
       * contexts.
       */

      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
        token,
        {
          secret: this.jwtSecret,
        },
      );

      if (!payload.sub || !payload.sessionId) {
        throw new UnauthorizedException('Invalid access token');
      }

      const userId = payload.sub;
      const sessionId = payload.sessionId;

      /*
       * --------------------------------------------------
       * 3. Verify database session
       * --------------------------------------------------
       *
       * JWT verification alone isn't enough.
       *
       * We also verify that the session:
       *
       * - belongs to the user
       * - hasn't been revoked
       * - hasn't expired
       */

      const session = await this.prisma.session.findFirst({
        where: {
          id: sessionId,

          userId,

          revokedAt: null,

          expiresAt: {
            gt: new Date(),
          },
        },

        select: {
          id: true,
          userId: true,
        },
      });

      if (!session) {
        throw new UnauthorizedException('Session is no longer active');
      }

      /*
       * --------------------------------------------------
       * 4. Attach authenticated user
       * --------------------------------------------------
       */

      request.user = {
        userId: session.userId,
        sessionId: session.id,
      };

      return true;
    } catch (error) {
      /*
       * Preserve our intentional UnauthorizedException.
       */

      if (error instanceof UnauthorizedException) {
        throw error;
      }

      /*
       * Hide JWT implementation details from clients.
       *
       * Examples:
       *
       * - expired token
       * - invalid signature
       * - malformed token
       * - invalid JWT
       * - wrong secret
       */

      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
