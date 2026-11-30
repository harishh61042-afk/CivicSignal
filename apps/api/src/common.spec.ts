import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AccessTokenGuard, RolesGuard, unwrapQueryRows } from './common';

function makeContext(user?: Record<string, unknown>, cookies: Record<string, string> = {}): ExecutionContext {
  const request: Record<string, unknown> = { cookies, user };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => jest.fn(),
    getClass: () => jest.fn(),
  } as unknown as ExecutionContext;
}

describe('request authorization guards', () => {
  it('rejects an access-token request without a cookie', async () => {
    const guard = new AccessTokenGuard({ verifyAsync: jest.fn() } as unknown as JwtService);
    await expect(guard.canActivate(makeContext())).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('blocks a citizen from an administrator route', () => {
    const reflector = { getAllAndOverride: () => ['administrator'] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const context = makeContext({ id: 'citizen-1', role: 'citizen' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('allows the route role', () => {
    const reflector = { getAllAndOverride: () => ['field_worker'] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const context = makeContext({ id: 'worker-1', role: 'field_worker' });
    expect(guard.canActivate(context)).toBe(true);
  });
});
describe('TypeORM PostgreSQL raw query rows', () => {
  it('unwraps UPDATE and DELETE records from the [rows, affected] result', () => {
    const rows=[{id:'n-1'}];
    expect(unwrapQueryRows([rows,1])).toEqual(rows);
  });

  it('leaves SELECT and INSERT row arrays unchanged', () => {
    const rows=[{id:'n-1'},{id:'n-2'}];
    expect(unwrapQueryRows(rows)).toBe(rows);
  });
});
