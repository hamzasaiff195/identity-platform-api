import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import type { AuthenticatedRequest } from './types/authenticated-request';

import type { Request, Response } from 'express';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({
    summary: 'Register a new user',
    description:
      'Creates a new user account, creates a password authentication identity, and sends an email verification link.',
  })
  @ApiBody({
    type: RegisterDto,
  })
  @ApiResponse({
    status: 201,
    description:
      'User registered successfully. A verification email has been sent.',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation failed.',
  })
  @ApiResponse({
    status: 409,
    description: 'Email is already registered.',
  })
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @ApiOperation({
    summary: 'Login',
    description: 'Authenticate a user and create a new session.',
  })
  @ApiResponse({
    status: 200,
    description: 'Login successful.',
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid email or password.',
  })
  @Post('login')
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true })
    res: Response,
  ) {
    const result = await this.authService.login(loginDto);

    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/auth',
    });

    return {
      accessToken: result.accessToken,
      sessionId: result.sessionId,
      expiresAt: result.expiresAt,
      user: result.user,
      systemRoles: result.systemRoles,
    };

    /*
     * Do NOT return the refresh token
     * to the browser JSON response.
     *
     * ResponseInterceptor will wrap
     * this automatically.
     */
    return {
      accessToken: result.accessToken,
    };
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Get current user',
    description: 'Returns the currently authenticated user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Current user returned successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: AuthenticatedRequest) {
    return this.authService.getCurrentUser(req.user.userId);
  }
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Get active sessions',
    description: 'Returns the authenticated user’s active sessions.',
  })
  @ApiResponse({
    status: 200,
    description: 'Active sessions returned successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  async getActiveSessions(@Req() req: any) {
    return this.authService.getActiveSessions(
      req.user.userId,
      req.user.sessionId,
    );
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Logout current device',
    description:
      'Revokes the session associated with the current access token.',
  })
  @ApiResponse({
    status: 200,
    description: 'Current session revoked successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  async logout(
    @Req() req: any,
    @Res({ passthrough: true })
    res: Response,
  ) {
    const result = await this.authService.logoutCurrentSession(
      req.user.userId,
      req.user.sessionId,
    );

    res.clearCookie('refresh_token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/auth',
    });

    return result;
  }

  /**
   *
   * @param req
   * @param res
   * @returns
   */
  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  async logoutAll(
    @Req() req: any,
    @Res({ passthrough: true })
    res: Response,
  ) {
    const result = await this.authService.logoutAllSessions(req.user.userId);

    res.clearCookie('refresh_token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/auth',
    });

    return result;
  }

  /**
   *
   * @param req
   * @param sessionId
   * @returns
   */
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Revoke a session',
    description: 'Revokes a specific user session.',
  })
  @ApiParam({
    name: 'sessionId',
    description: 'Session UUID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Session revoked successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 404,
    description: 'Session not found.',
  })
  @UseGuards(JwtAuthGuard)
  @Delete('sessions/:sessionId')
  async revokeSession(@Req() req: any, @Param('sessionId') sessionId: string) {
    return this.authService.revokeSession(req.user.userId, sessionId);
  }

  /**
   *
   * @param req
   * @param res
   * @returns
   */
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = (
      req as Request & {
        cookies?: {
          refresh_token?: string;
        };
      }
    ).cookies?.refresh_token;

    const result = await this.authService.refresh(refreshToken);

    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,

      secure: process.env.NODE_ENV === 'production',

      sameSite: 'lax',

      path: '/auth',

      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return {
      accessToken: result.accessToken,
      expiresAt: result.expiresAt,
    };
  }

  /**
   *
   * @param forgotPasswordDto
   * @returns
   */
  @Post('forgot-password')
  @ApiOperation({
    summary: 'Request password reset',
    description:
      'Creates a short-lived password reset challenge and sends a reset link by email.',
  })
  @ApiBody({
    type: ForgotPasswordDto,
  })
  @ApiResponse({
    status: 200,
    description:
      'Password reset request processed without revealing whether the email exists.',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation failed.',
  })
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return this.authService.forgotPassword(forgotPasswordDto);
  }

  /**
   *
   * @param resetPasswordDto
   * @returns
   */
  @Post('reset-password')
  @ApiOperation({
    summary: 'Reset password',
    description:
      'Resets the user password using a valid password reset challenge and revokes all existing sessions.',
  })
  @ApiBody({
    type: ResetPasswordDto,
  })
  @ApiResponse({
    status: 200,
    description:
      'Password reset successfully and all existing sessions revoked.',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation failed.',
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid, expired, or already-used password reset token.',
  })
  async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.authService.resetPassword(resetPasswordDto);
  }
}
