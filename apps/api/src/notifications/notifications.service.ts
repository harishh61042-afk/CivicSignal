import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SessionUser, unwrapQueryRows } from '../common';

@Injectable()
export class NotificationsService {
  constructor(private readonly db: DataSource) {}

  async list(user: SessionUser) {
    const [rows, unread] = await Promise.all([
      this.db.query(`SELECT id,complaint_id AS "complaintId",kind,title,message,read_at AS "readAt",created_at AS "createdAt" FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`, [user.id]),
      this.db.query('SELECT count(*)::int AS count FROM notifications WHERE user_id=$1 AND read_at IS NULL', [user.id]),
    ]);
    return { data: rows, unreadCount: unread[0].count };
  }

  async markRead(user: SessionUser, id: string) {
    const rows = unwrapQueryRows<{id:string;readAt:Date}>(await this.db.query('UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2 RETURNING id,read_at AS "readAt"', [id,user.id]));
    if (!rows[0]) throw new NotFoundException('Notification not found.');
    return rows[0];
  }

  async markAllRead(user: SessionUser) {
    const rows = unwrapQueryRows<{id:string}>(await this.db.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL RETURNING id', [user.id]));
    return { updated: rows.length };
  }

  async preferences(user: SessionUser) {
    const rows = await this.db.query('SELECT in_app AS "inApp",email FROM notification_preferences WHERE user_id=$1', [user.id]);
    return rows[0] ?? { inApp: true, email: false };
  }

  async updatePreferences(user: SessionUser, values: { inApp: boolean; email: boolean }) {
    const rows = unwrapQueryRows<{inApp:boolean;email:boolean}>(await this.db.query(`INSERT INTO notification_preferences(user_id,in_app,email) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET in_app=EXCLUDED.in_app,email=EXCLUDED.email,updated_at=now() RETURNING in_app AS "inApp",email`, [user.id,values.inApp,values.email]));
    await this.db.query('UPDATE users SET email_notifications=$2,updated_at=now() WHERE id=$1', [user.id,values.email]);
    return rows[0];
  }
}
