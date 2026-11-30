import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { createHash, createHmac } from 'node:crypto';
import { UserRole } from './domain';

export type SessionUser = { id: string; email: string; role: UserRole; fullName: string; preferredLanguage?: 'en'|'te'|'hi' };
export type AuthenticatedRequest = Request & { user: SessionUser };

/** Normalize TypeORM's PostgreSQL raw query result: UPDATE/DELETE return [rows, affected], INSERT/SELECT return rows. */
export function unwrapQueryRows<T>(result: T[] | [T[], number]): T[] {
  if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') {
    return result[0] as T[];
  }
  return result as T[];
}

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): SessionUser => {
  return context.switchToHttp().getRequest<AuthenticatedRequest>().user;
});

export const Roles = (...roles: UserRole[]) => SetMetadata('roles', roles);

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.access_token as string | undefined;
    if (!token) throw new UnauthorizedException('Please sign in to continue.');
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; email: string; role: UserRole; fullName: string; preferredLanguage?: 'en'|'te'|'hi' }>(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
      request.user = { id: payload.sub, email: payload.email, role: payload.role, fullName: payload.fullName, preferredLanguage: payload.preferredLanguage ?? 'en' };
      return true;
    } catch {
      throw new UnauthorizedException('Your session has expired. Please sign in again.');
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[]>('roles', [context.getHandler(), context.getClass()]);
    if (!roles?.length) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new UnauthorizedException();
    if (!roles.includes(request.user.role)) throw new ForbiddenException('Your account does not have access to this action.');
    return true;
  }
}

export function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function clientIpHash(request: Request): string | null {
  const ip = request.ip;
  if (!ip) return null;
  const key = process.env.JWT_ACCESS_SECRET ?? 'development-only';
  return createHmac('sha256', key).update(ip).digest('hex');
}
