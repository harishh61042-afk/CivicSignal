import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto';
import { SessionUser, unwrapQueryRows } from '../common';
import { MailService } from '../mail/mail.service';

const TOKEN_COOKIE_OPTIONS = { httpOnly: true, sameSite: 'strict' as const, secure: process.env.COOKIE_SECURE === 'true', path: '/' };

@Injectable()
export class AuthService {
  constructor(private readonly db: DataSource, private readonly jwt: JwtService, private readonly config: ConfigService, private readonly mail: MailService) {}

  async register(dto: RegisterDto): Promise<SessionUser> {
    const email = dto.email.trim().toLowerCase();
    const exists = await this.db.query('SELECT id FROM users WHERE email=$1', [email]);
    if (exists.length) throw new BadRequestException('An account with this email already exists.');
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const rows = unwrapQueryRows<Record<string, unknown>>(await this.db.query(
      `INSERT INTO users(email,password_hash,full_name,phone,role) VALUES($1,$2,$3,$4,'citizen') RETURNING id,email,full_name AS "fullName",role,preferred_language AS "preferredLanguage"`,
      [email, passwordHash, dto.fullName.trim(), dto.phone?.trim() || null],
    ));
    const user = this.toUser(rows[0]);
    await this.db.query('INSERT INTO notification_preferences(user_id) VALUES($1)', [user.id]);
    await this.db.query('INSERT INTO consent_records(user_id,consent_type,policy_version,granted) VALUES($1,$2,$3,true)', [user.id, 'terms', '2026-11-29']);
    await this.db.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES($1,$2,$3,$1)', [user.id, 'account.registered', 'user']);
    return user;
  }

  async guestLogin(): Promise<{ user: SessionUser; accessToken: string; refreshToken: string }> {
    const email = `guest-${randomBytes(8).toString('hex')}@civicsignal.local`;
    const passwordHash = await argon2.hash(randomBytes(32).toString('hex'), { type: argon2.argon2id });
    const rows = unwrapQueryRows<Record<string, unknown>>(await this.db.query(
      `INSERT INTO users(email,password_hash,full_name,phone,role) VALUES($1,$2,$3,$4,'citizen') RETURNING id,email,full_name AS "fullName",role,preferred_language AS "preferredLanguage"`,
      [email, passwordHash, 'Guest User', null],
    ));
    const user = this.toUser(rows[0]);
    await this.db.query('INSERT INTO notification_preferences(user_id) VALUES($1)', [user.id]);
    await this.db.query('INSERT INTO consent_records(user_id,consent_type,policy_version,granted) VALUES($1,$2,$3,true)', [user.id, 'terms', '2026-11-29']);
    await this.db.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES($1,$2,$3,$1)', [user.id, 'auth.guest_login', 'user']);
    const pair = await this.issueTokens(user);
    return { user, ...pair };
  }

  async login(dto: LoginDto, ipHash: string | null): Promise<{ user: SessionUser; accessToken: string; refreshToken: string }> {
    const email = dto.email.trim().toLowerCase();
    const rows = await this.db.query('SELECT id,email,password_hash,full_name AS "fullName",role,status,preferred_language AS "preferredLanguage" FROM users WHERE email=$1', [email]);
    const userRow = rows[0];
    const valid = userRow ? await argon2.verify(userRow.password_hash, dto.password).catch(() => false) : false;
    if (!valid || userRow.status !== 'active') {
      await this.db.query('INSERT INTO audit_logs(actor_id,action,entity_type,metadata,ip_hash) VALUES(NULL,$1,$2,$3::jsonb,$4)', ['auth.login_failed', 'user', JSON.stringify({ reason: 'invalid_credentials' }), ipHash]);
      throw new UnauthorizedException('Email or password is incorrect.');
    }
    const user = this.toUser(userRow);
    const pair = await this.issueTokens(user);
    await this.db.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,ip_hash) VALUES($1,$2,$3,$1,$4)', [user.id, 'auth.login_succeeded', 'user', ipHash]);
    return { user, ...pair };
  }

  async issueTokens(user: SessionUser): Promise<{ accessToken: string; refreshToken: string }> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, role: user.role, fullName: user.fullName, preferredLanguage: user.preferredLanguage ?? 'en' }, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '15m',
    });
    const refreshToken = await this.jwt.signAsync({ sub: user.id, type: 'refresh' }, {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'), expiresIn: '7d',
    });
    await this.db.query('INSERT INTO refresh_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval \'7 days\')', [user.id, this.hash(refreshToken)]);
    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string): Promise<{ user: SessionUser; accessToken: string; refreshToken: string }> {
    if (!refreshToken) throw new UnauthorizedException('Please sign in again.');
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; type: string }>(refreshToken, { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') });
      if (payload.type !== 'refresh') throw new UnauthorizedException();
      const session = unwrapQueryRows<{user_id:string}>(await this.db.query(
        `UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now() RETURNING user_id`,
        [this.hash(refreshToken)],
      ));
      if (!session[0]) throw new UnauthorizedException();
      const users = await this.db.query('SELECT id,email,full_name AS "fullName",role,preferred_language AS "preferredLanguage" FROM users WHERE id=$1 AND status=$2', [payload.sub, 'active']);
      if (!users[0]) throw new UnauthorizedException();
      const user = this.toUser(users[0]);
      return { user, ...(await this.issueTokens(user)) };
    } catch {
      throw new UnauthorizedException('Your session has expired. Please sign in again.');
    }
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.db.query('UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [this.hash(refreshToken)]);
  }

  async getUser(id: string): Promise<SessionUser | null> {
    const rows = await this.db.query('SELECT id,email,full_name AS "fullName",role,preferred_language AS "preferredLanguage" FROM users WHERE id=$1 AND status=$2', [id, 'active']);
    return rows[0] ? this.toUser(rows[0]) : null;
  }

  async profile(id: string) {
    const rows = await this.db.query('SELECT id,email,full_name AS "fullName",phone,role,preferred_language AS "preferredLanguage",created_at AS "createdAt" FROM users WHERE id=$1 AND status=$2',[id,'active']);
    return rows[0] ?? null;
  }

  async updateProfile(user: SessionUser, values: { fullName?: string; phone?: string; preferredLanguage?: 'en'|'te'|'hi' }): Promise<SessionUser> {
    const result = unwrapQueryRows<Record<string, unknown>>(await this.db.query(
      'UPDATE users SET full_name=COALESCE($2,full_name), phone=COALESCE($3,phone), preferred_language=COALESCE($4,preferred_language), updated_at=now() WHERE id=$1 RETURNING id,email,full_name AS "fullName",role,preferred_language AS "preferredLanguage"',
      [user.id, values.fullName?.trim() || null, values.phone?.trim() || null, values.preferredLanguage ?? null],
    ));
    return this.toUser(result[0]);
  }

  async changePassword(user: SessionUser, currentPassword: string, newPassword: string): Promise<void> {
    const result = await this.db.query('SELECT password_hash FROM users WHERE id=$1', [user.id]);
    if (!result[0] || !(await argon2.verify(result[0].password_hash, currentPassword).catch(() => false))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.db.query('UPDATE users SET password_hash=$2,updated_at=now() WHERE id=$1', [user.id, passwordHash]);
    await this.db.query('UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [user.id]);
    await this.db.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES($1,$2,$3,$1)', [user.id, 'auth.password_changed', 'user']);
  }

  async requestPasswordReset(emailValue: string): Promise<void> {
    const email = emailValue.trim().toLowerCase();
    const users = await this.db.query('SELECT id,email,full_name FROM users WHERE email=$1 AND status=$2', [email, 'active']);
    if (!users[0]) return;
    const token = randomBytes(32).toString('hex');
    await this.db.query('INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval \'30 minutes\')', [users[0].id, this.hash(token)]);
    const webOrigin = this.config.get<string>('WEB_ORIGIN', 'http://localhost:5173');
    const link = `${webOrigin}/reset-password?token=${encodeURIComponent(token)}`;
    await this.mail.sendPasswordReset(users[0].email, users[0].full_name, link);
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const tokenHash = this.hash(dto.token);
    const rows = unwrapQueryRows<{user_id:string}>(await this.db.query(
      `UPDATE password_reset_tokens SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() RETURNING user_id`,
      [tokenHash],
    ));
    if (!rows[0]) throw new BadRequestException('This password reset link is invalid or expired. Request a new one.');
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    await this.db.query('UPDATE users SET password_hash=$2,updated_at=now() WHERE id=$1', [rows[0].user_id, passwordHash]);
    await this.db.query('UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [rows[0].user_id]);
  }

  private toUser(row: Record<string, unknown>): SessionUser {
    return { id: String(row.id), email: String(row.email), fullName: String(row.fullName), role: row.role as SessionUser['role'], preferredLanguage: row.preferredLanguage === 'te' || row.preferredLanguage === 'hi' ? row.preferredLanguage : 'en' };
  }

  private hash(token: string): string { return createHash('sha256').update(token).digest('hex'); }
}

export const authCookieOptions = TOKEN_COOKIE_OPTIONS;
