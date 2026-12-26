import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AccessTokenGuard, CurrentUser, SessionUser } from '../common';
import { AuthService, authCookieOptions } from './auth.service';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, ProfileDto, RegisterDto, ResetPasswordDto } from './auth.dto';
import { clientIpHash } from '../common';

@ApiTags('authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a citizen account' })
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response) {
    const user = await this.auth.register(dto);
    const pair = await this.auth.issueTokens(user);
    response.cookie('access_token', pair.accessToken, { ...authCookieOptions, maxAge: 15 * 60 * 1000 });
    response.cookie('refresh_token', pair.refreshToken, { ...authCookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
    return { user };
  }

  @Post('login')
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in a citizen, administrator or field worker' })
  async login(@Body() dto: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(dto, clientIpHash(request));
    response.cookie('access_token', result.accessToken, { ...authCookieOptions, maxAge: 15 * 60 * 1000 });
    response.cookie('refresh_token', result.refreshToken, { ...authCookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
    return { user: result.user };
  }

  @Post('guest-login')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in as a temporary guest citizen' })
  async guestLogin(@Res({ passthrough: true }) response: Response) {
    const result = await this.auth.guestLogin();
    response.cookie('access_token', result.accessToken, { ...authCookieOptions, maxAge: 15 * 60 * 1000 });
    response.cookie('refresh_token', result.refreshToken, { ...authCookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
    return { user: result.user };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.refresh(request.cookies?.refresh_token);
    response.cookie('access_token', result.accessToken, { ...authCookieOptions, maxAge: 15 * 60 * 1000 });
    response.cookie('refresh_token', result.refreshToken, { ...authCookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
    return { user: result.user };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.cookies?.refresh_token);
    response.clearCookie('access_token', authCookieOptions);
    response.clearCookie('refresh_token', authCookieOptions);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  async me(@CurrentUser() user: SessionUser) { return { user: await this.auth.getUser(user.id) }; }

  @Get('profile')
  @UseGuards(AccessTokenGuard)
  getProfile(@CurrentUser() user: SessionUser) { return this.auth.profile(user.id); }

  @Patch('profile')
  @UseGuards(AccessTokenGuard)
  async profile(@CurrentUser() user: SessionUser, @Body() dto: ProfileDto) {
    const updated = await this.auth.updateProfile(user, dto);
    return { user: updated };
  }

  @Post('change-password')
  @UseGuards(AccessTokenGuard)
  @HttpCode(204)
  async changePassword(@CurrentUser() user: SessionUser, @Body() dto: ChangePasswordDto, @Res({ passthrough: true }) response: Response) {
    await this.auth.changePassword(user, dto.currentPassword, dto.newPassword);
    response.clearCookie('access_token', authCookieOptions);
    response.clearCookie('refresh_token', authCookieOptions);
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(202)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.requestPasswordReset(dto.email);
    return { message: 'If the account exists, check the configured local mail inbox for reset instructions.' };
  }

  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@Body() dto: ResetPasswordDto) { await this.auth.resetPassword(dto); }
}
