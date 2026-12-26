import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { MailService } from '../mail/mail.service';
import { LoginDto, RegisterDto } from './auth.dto';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const makeService = (query: jest.Mock) => new AuthService(
    { query } as unknown as DataSource,
    {} as JwtService,
    {} as ConfigService,
    {} as MailService,
  );

  it('does not create a duplicate citizen account', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 'existing-user' }]);
    const service = makeService(query);

    await expect(service.register(Object.assign(new RegisterDto(), {
      email: 'Citizen@example.test', fullName: 'Citizen Example', password: 'LongSecure!Password123',
    }))).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('SELECT id FROM users WHERE email=$1', ['citizen@example.test']);
  });

  it('returns a generic login error and records no email in failed-login metadata', async () => {
    const query = jest.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const service = makeService(query);
    const dto = Object.assign(new LoginDto(), { email: 'private.person@example.test', password: 'wrong-password' });

    await expect(service.login(dto, 'hashed-ip-value')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(query).toHaveBeenNthCalledWith(2,
      expect.stringContaining('INSERT INTO audit_logs(actor_id,action,entity_type,metadata,ip_hash)'),
      ['auth.login_failed', 'user', JSON.stringify({ reason: 'invalid_credentials' }), 'hashed-ip-value'],
    );
    expect(JSON.stringify(query.mock.calls[1])).not.toContain('private.person@example.test');
  });

  it('rejects a refresh token when PostgreSQL reports no updated session rows',async()=>{
    const query=jest.fn().mockResolvedValue([[],0]);
    const jwt={verifyAsync:jest.fn().mockResolvedValue({sub:'user-1',type:'refresh'})} as unknown as JwtService;
    const config={getOrThrow:jest.fn().mockReturnValue('test-secret')} as unknown as ConfigService;
    const service=new AuthService({query} as unknown as DataSource,jwt,config,{} as MailService);
    await expect(service.refresh('already-revoked-token')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
