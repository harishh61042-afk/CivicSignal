import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { SessionUser, unwrapQueryRows } from '../common';
import { MailService } from '../mail/mail.service';
import { CreateDepartmentDto, CreateWorkerDto, UpdateCategoryDto, UpdateWorkerDto } from './admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly db: DataSource,private readonly mail: MailService) {}

  async workers() {
    return this.db.query(`SELECT u.id,u.email,u.full_name AS "fullName",u.department_id AS "departmentId",d.name AS department,w.specializations,w.service_area AS "serviceArea",w.availability,w.max_active_tasks AS "maxActiveTasks",u.status,u.created_at AS "createdAt",(SELECT count(*)::int FROM assignments a WHERE a.worker_id=u.id AND a.status='active') AS "activeTasks" FROM users u JOIN worker_profiles w ON w.user_id=u.id LEFT JOIN departments d ON d.id=u.department_id WHERE u.role='field_worker' ORDER BY u.full_name`);
  }

  async createWorker(actor: SessionUser,dto: CreateWorkerDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.db.query('SELECT id FROM users WHERE email=$1',[email]);
    if (existing.length) throw new BadRequestException('An account with this email already exists.');
    const department = await this.db.query('SELECT id FROM departments WHERE id=$1 AND active=true',[dto.departmentId]);
    if (!department.length) throw new BadRequestException('Select an active municipal department.');
    const passwordHash = await argon2.hash(randomBytes(48).toString('base64'),{ type: argon2.argon2id });
    const rows = unwrapQueryRows<{id:string;email:string;fullName:string}>(await this.db.query(`INSERT INTO users(email,password_hash,full_name,role,department_id) VALUES($1,$2,$3,'field_worker',$4) RETURNING id,email,full_name AS "fullName"`,[email,passwordHash,dto.fullName.trim(),dto.departmentId]));
    const worker = rows[0];
    await this.db.query('INSERT INTO worker_profiles(user_id,specializations,service_area) VALUES($1,$2,$3)',[worker.id,dto.specializations,dto.serviceArea?.trim() || null]);
    await this.db.query('INSERT INTO notification_preferences(user_id) VALUES($1)',[worker.id]);
    const token = randomBytes(32).toString('hex');
    await this.db.query('INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval \'24 hours\')',[worker.id,this.hash(token)]);
    const link = `http://localhost:5173/reset-password?token=${encodeURIComponent(token)}`;
    const emailSent = await this.mail.sendPasswordReset(email,dto.fullName.trim(),link);
    await this.audit(actor.id,'worker.created','user',worker.id,{departmentId:dto.departmentId,specializations:dto.specializations,emailSent});
    return { ...worker, invitationEmailSent: emailSent, setupInstructions: emailSent ? 'The local email is available in Mailpit.' : 'Email delivery was unavailable. The worker can use Forgot password after Mailpit is started.' };
  }

  async updateWorker(actor: SessionUser,id: string,dto: UpdateWorkerDto) {
    const exists = await this.db.query(`SELECT u.id FROM users u JOIN worker_profiles w ON w.user_id=u.id WHERE u.id=$1 AND u.role='field_worker'`,[id]);
    if (!exists.length) throw new NotFoundException('Field worker not found.');
    if (dto.departmentId) {
      const department = await this.db.query('SELECT id FROM departments WHERE id=$1 AND active=true',[dto.departmentId]);
      if (!department.length) throw new BadRequestException('Select an active municipal department.');
    }
    await this.db.transaction(async (manager) => {
      if (dto.departmentId) await manager.query('UPDATE users SET department_id=$2,updated_at=now() WHERE id=$1',[id,dto.departmentId]);
      await manager.query(`UPDATE worker_profiles SET availability=COALESCE($2,availability),specializations=COALESCE($3,specializations),service_area=COALESCE($4,service_area) WHERE user_id=$1`,[id,dto.availability ?? null,dto.specializations ?? null,dto.serviceArea?.trim() || null]);
      await manager.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'worker.updated','user',$2,$3::jsonb)`,[actor.id,id,JSON.stringify(dto)]);
    });
    return (await this.workers()).find((worker: Record<string,unknown>) => worker.id===id);
  }

  async departments() { return this.db.query('SELECT id,name,description,active,created_at AS "createdAt" FROM departments ORDER BY name'); }

  async createDepartment(actor: SessionUser,dto: CreateDepartmentDto) {
    try {
      const rows = unwrapQueryRows<{id:string;name:string;description:string;active:boolean}>(await this.db.query('INSERT INTO departments(name,description) VALUES($1,$2) RETURNING id,name,description,active',[dto.name.trim(),dto.description?.trim() || '']));
      await this.audit(actor.id,'department.created','department',rows[0].id);
      return rows[0];
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new BadRequestException('A department with this name already exists.');
      throw error;
    }
  }

  async categories() { return this.db.query(`SELECT c.key,c.label,c.department_id AS "departmentId",d.name AS department,c.active FROM issue_categories c LEFT JOIN departments d ON d.id=c.department_id ORDER BY c.label`); }

  async updateCategory(actor: SessionUser,key: string,dto: UpdateCategoryDto) {
    const rows = unwrapQueryRows<{key:string;label:string;departmentId:string|null}>(await this.db.query('UPDATE issue_categories SET department_id=$2 WHERE key=$1 RETURNING key,label,department_id AS "departmentId"',[key,dto.departmentId]));
    if (!rows.length) throw new NotFoundException('Issue category not found.');
    await this.audit(actor.id,'category.department_changed','issue_category',undefined,{key,departmentId:dto.departmentId});
    return rows[0];
  }

  async duplicateQueue(decision='pending') {
    const allowed = ['pending','linked','rejected','reopened'];
    if (!allowed.includes(decision)) throw new BadRequestException('Invalid duplicate review filter.');
    return this.db.query(`SELECT d.id,d.score,d.factors,d.decision,d.created_at AS "createdAt",c.id AS "complaintId",c.reference AS "reference",c.title AS "title",c.category AS "category",c.status AS "status",c.priority_level AS "priorityLevel",c2.id AS "candidateId",c2.reference AS "candidateReference",c2.title AS "candidateTitle",c2.category AS "candidateCategory",c2.status AS "candidateStatus",ST_Distance(c.location,c2.location)::int AS "distanceMeters" FROM duplicate_candidates d JOIN complaints c ON c.id=d.complaint_id JOIN complaints c2 ON c2.id=d.candidate_id WHERE d.decision=$1 ORDER BY d.score DESC,d.created_at DESC LIMIT 300`,[decision]);
  }

  async auditLogs(pageValue=1,limitValue=50) {
    const page = Math.max(1,Math.min(1000,pageValue)); const limit = Math.max(1,Math.min(100,limitValue));
    return this.db.query(`SELECT a.id,a.action,a.entity_type AS "entityType",a.entity_id AS "entityId",a.metadata,a.created_at AS "createdAt",u.full_name AS "actorName" FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT $1 OFFSET $2`,[limit,(page-1)*limit]);
  }

  private async audit(actor: string,action: string,entity: string,id: string|undefined,metadata: Record<string,unknown>={}) {
    await this.db.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5::jsonb)',[actor,action,entity,id ?? null,JSON.stringify(metadata)]);
  }
  private hash(token: string) { return createHash('sha256').update(token).digest('hex'); }
}
