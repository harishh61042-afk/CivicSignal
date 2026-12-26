import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { SessionUser, unwrapQueryRows } from '../common';

@Injectable()
export class PrivacyService {
  constructor(private readonly db: DataSource) {}

  async request(user: SessionUser,reason?: string) {
    const existing = await this.db.query(`SELECT id FROM data_deletion_requests WHERE user_id=$1 AND status='pending'`,[user.id]);
    if (existing.length) throw new BadRequestException('You already have a pending data deletion request.');
    const rows = unwrapQueryRows<{id:string;status:string;createdAt:Date}>(await this.db.query(`INSERT INTO data_deletion_requests(user_id,reason) VALUES($1,$2) RETURNING id,status,created_at AS "createdAt"`,[user.id,reason?.trim() || null]));
    return rows[0];
  }

  async requestStatus(user: SessionUser) {
    return this.db.query('SELECT id,status,reason,created_at AS "createdAt",reviewed_at AS "reviewedAt" FROM data_deletion_requests WHERE user_id=$1 ORDER BY created_at DESC',[user.id]);
  }

  async requests() {
    return this.db.query(`SELECT r.id,r.status,r.reason,r.created_at AS "createdAt",r.reviewed_at AS "reviewedAt",u.email,u.full_name AS "fullName",u.id AS "userId" FROM data_deletion_requests r JOIN users u ON u.id=r.user_id ORDER BY r.created_at ASC LIMIT 500`);
  }

  async review(actor: SessionUser,id: string,decision: 'approve'|'reject',reason: string) {
    const request = (await this.db.query(`SELECT id,user_id AS "userId",status FROM data_deletion_requests WHERE id=$1`,[id]))[0];
    if (!request) throw new NotFoundException('Data request not found.');
    if (request.status !== 'pending') throw new BadRequestException('This data request has already been reviewed.');
    if (decision === 'reject') {
      await this.db.query(`UPDATE data_deletion_requests SET status='rejected',reason=COALESCE(reason,'') || E'\nReview: ' || $3,reviewed_by=$2,reviewed_at=now() WHERE id=$1`,[id,actor.id,reason.trim()]);
      await this.db.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'privacy.deletion_rejected','data_deletion_request',$2,$3::jsonb)`,[actor.id,id,JSON.stringify({reason:reason.trim()})]);
      return { status: 'rejected' };
    }
    await this.db.transaction(async (manager) => {
      const anonymized = `deleted-${request.userId}@account.invalid`;
      const hash = await argon2.hash(randomBytes(48).toString('hex'),{ type: argon2.argon2id });
      await manager.query(`UPDATE users SET email=$2,password_hash=$3,full_name='Deleted user',phone=NULL,status='pending_deletion',email_notifications=false,updated_at=now() WHERE id=$1`,[request.userId,anonymized,hash]);
      await manager.query('DELETE FROM refresh_sessions WHERE user_id=$1',[request.userId]);
      await manager.query('DELETE FROM password_reset_tokens WHERE user_id=$1',[request.userId]);
      await manager.query('DELETE FROM notification_preferences WHERE user_id=$1',[request.userId]);
      await manager.query('DELETE FROM notifications WHERE user_id=$1',[request.userId]);
      await manager.query('DELETE FROM complaint_followers WHERE user_id=$1',[request.userId]);
      await manager.query('DELETE FROM feedback WHERE user_id=$1',[request.userId]);
      await manager.query('DELETE FROM consent_records WHERE user_id=$1',[request.userId]);
      await manager.query(`UPDATE data_deletion_requests SET status='completed',reason=COALESCE(reason,'') || E'\nReview: ' || $3,reviewed_by=$2,reviewed_at=now() WHERE id=$1`,[id,actor.id,reason.trim()]);
      await manager.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'privacy.deletion_completed','user',$2,$3::jsonb)`,[actor.id,request.userId,JSON.stringify({requestId:id,reason:reason.trim(),personalDataAnonymized:true})]);
    });
    return { status: 'completed', personalDataAnonymized: true, complaintHistoryRetained: true };
  }
}
