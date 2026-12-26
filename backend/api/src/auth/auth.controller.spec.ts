import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';

describe('AuthController HTTP integration', () => {
  let app: INestApplication;
  const user = { id: 'citizen-1', email: 'citizen@example.test', fullName: 'Citizen Example', role: 'citizen' as const };
  const auth = {
    register: jest.fn(), issueTokens: jest.fn(), getUser: jest.fn(),
  };

  beforeAll(async () => {
    auth.register.mockResolvedValue(user);
    auth.issueTokens.mockResolvedValue({ accessToken: 'signed-access-token', refreshToken: 'signed-refresh-token' });
    auth.getUser.mockResolvedValue(user);
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: JwtService, useValue: { verifyAsync: jest.fn().mockResolvedValue({ sub: user.id, email: user.email, fullName: user.fullName, role: user.role }) } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => { await app.close(); });

  beforeEach(() => { auth.register.mockClear(); auth.issueTokens.mockClear(); });

  it('rejects invalid citizen registration input at the HTTP boundary', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/register').send({
      email: 'bad-email', fullName: 'A', password: 'weak',
    }).expect(400);
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('creates only a citizen session and sets HttpOnly cookies', async () => {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/register').send({
      email: user.email, fullName: user.fullName, password: 'LongSecure!Password123',
    }).expect(201);

    expect(response.body).toEqual({ user });
    expect(auth.register).toHaveBeenCalledWith(expect.objectContaining({ email: user.email, fullName: user.fullName }));
    expect(auth.issueTokens).toHaveBeenCalledWith(user);
    const cookies = String(response.headers['set-cookie']);
    expect(cookies).toContain('access_token=');
    expect(cookies).toContain('refresh_token=');
    expect(cookies).toMatch(/HttpOnly/i);
  });

  it('requires a signed access cookie for the current-user endpoint', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    const response = await request(app.getHttpServer()).get('/api/v1/auth/me')
      .set('Cookie', 'access_token=valid-token').expect(200);
    expect(response.body).toEqual({ user });
  });
});
