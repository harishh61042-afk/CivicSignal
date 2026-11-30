import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import sharp from 'sharp';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SessionUser, unwrapQueryRows } from '../common';
import { canTransition, ComplaintStatus, ISSUE_CATEGORIES, IssueCategory, priorityLevel, scoreDuplicateMatch, scoreWorkerRecommendation } from '../domain';
import { PriorityService } from './priority.service';
import { AssignmentDto, CreateComplaintDto, FeedbackDto, ListComplaintsDto, NearbyComplaintsDto, ProgressDto, PriorityOverrideDto, StatusUpdateDto } from './complaints.dto';
import { MailService } from '../mail/mail.service';

type ProcessedImage = { storageKey: string; contentType: string; buffer: Buffer; width: number; height: number; imageAnalysis?: Record<string, unknown> };
type AiClassification = { category: IssueCategory; similarity: number; alternatives: unknown[]; low_confidence: boolean; explanation: string; model: string; processing_status: string };

@Injectable()
export class ComplaintsService implements OnModuleInit {
  private readonly logger = new Logger(ComplaintsService.name);
  private processing = false;

  constructor(private readonly db: DataSource, private readonly config: ConfigService, private readonly priority: PriorityService, private readonly mail: MailService) {}

  onModuleInit(): void {
    void this.db.query("UPDATE complaints SET ai_status='queued',ai_attempts=GREATEST(ai_attempts-1,0) WHERE ai_status='processing'")
      .then(() => this.drainQueue())
      .catch((error: unknown) => this.logger.error(`Could not recover AI queue: ${this.message(error)}`));
  }

  async categories() {
    return this.db.query('SELECT key,label,department_id AS "departmentId" FROM issue_categories WHERE active=true ORDER BY label');
  }

  async classify(title: string, description: string): Promise<AiClassification> {
    return this.aiJson<AiClassification>('/classify', { title, description }, 90_000);
  }

  async transcriptionStatus():Promise<Record<string,unknown>>{
    const base=this.config.get<string>('AI_SERVICE_URL','http://localhost:8000').replace(/\/$/,'');
    try{
      const response=await fetch(`${base}/voice/status`,{headers:{'x-service-token':this.config.getOrThrow<string>('AI_SERVICE_TOKEN')},signal:AbortSignal.timeout(3000)});
      if(!response.ok)return {available:false,languages:['en','te','hi'],notice:'The local transcription service is unavailable. Text reporting remains available.'};
      return await response.json() as Record<string,unknown>;
    }catch{return {available:false,languages:['en','te','hi'],notice:'The local transcription service is unavailable. Text reporting remains available.'};}
  }

  async transcribeVoice(file:Express.Multer.File,language:'en'|'te'|'hi'){
    if(!file?.buffer||file.size>10*1024*1024)throw new BadRequestException('Voice recordings must be 10 MB or smaller.');
    const base=this.config.get<string>('AI_SERVICE_URL','http://localhost:8000').replace(/\/$/,'');
    const form=new FormData();
    form.append('audio',new Blob([new Uint8Array(file.buffer)],{type:file.mimetype}),'voice-note');
    form.append('language',language);
    let response:Response;
    try{response=await fetch(`${base}/transcribe`,{method:'POST',headers:{'x-service-token':this.config.getOrThrow<string>('AI_SERVICE_TOKEN')},body:form,signal:AbortSignal.timeout(120_000)});}
    catch{throw new ServiceUnavailableException('Local voice transcription is unreachable. You can still enter the report text manually.');}
    const result=await response.json().catch(()=>({detail:'The local transcription service could not process this recording.'})) as {detail?:string;message?:string};
    if(!response.ok)throw new ServiceUnavailableException(result.detail??result.message??'Local voice transcription is unavailable.');
    return result;
  }

  async create(user: SessionUser, dto: CreateComplaintDto, files: Express.Multer.File[], idempotencyToken?: string) {
    if (!files?.length) throw new BadRequestException('Add at least one issue photograph.');
    if (files.length > 5) throw new BadRequestException('Upload no more than five photographs.');
    const idempotencyKey = idempotencyToken ? createHash('sha256').update(`${user.id}:${idempotencyToken}`).digest('hex') : null;
    if (idempotencyKey) {
      const prior = await this.db.query(`SELECT c.id,c.reference,c.status,c.category,c.created_at AS "createdAt",c.ai_status AS "aiStatus",(SELECT count(*)::int FROM complaint_images i WHERE i.complaint_id=c.id) AS "imageCount" FROM complaints c WHERE c.reporter_id=$1 AND c.idempotency_key=$2`, [user.id,idempotencyKey]);
      if (prior[0]) return { ...prior[0], imageCount: Number(prior[0].imageCount), message: 'This report was already submitted.' };
    }
    const processed: ProcessedImage[] = await Promise.all(files.map((file) => this.processUpload(file)));
    const uploadDir = this.uploadDir();
    await mkdir(uploadDir, { recursive: true });
    try {
      for (const image of processed) await writeFile(join(uploadDir, image.storageKey), image.buffer, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      await Promise.all(processed.map((image) => unlink(join(uploadDir, image.storageKey)).catch(() => undefined)));
      throw error;
    }

    const queryRunner = this.db.createQueryRunner();
    try {
      await queryRunner.connect();
      await queryRunner.startTransaction();
      // Serializes concurrent nearby report intake so the durable duplicate pass sees a consistent set.
      await queryRunner.query("SELECT pg_advisory_xact_lock(hashtext('civicsignal-report-intake'))");
      if (idempotencyKey) {
        const prior = await queryRunner.query(`SELECT c.id,c.reference,c.status,c.category,c.created_at AS "createdAt",c.ai_status AS "aiStatus",(SELECT count(*)::int FROM complaint_images i WHERE i.complaint_id=c.id) AS "imageCount" FROM complaints c WHERE c.reporter_id=$1 AND c.idempotency_key=$2`, [user.id,idempotencyKey]);
        if (prior[0]) {
          await queryRunner.commitTransaction();
          await Promise.all(processed.map((image) => unlink(join(uploadDir,image.storageKey)).catch(() => undefined)));
          return { ...prior[0], imageCount: Number(prior[0].imageCount), message: 'This report was already submitted.' };
        }
      }
      const reference = this.reference();
      const severity = dto.severity ?? 2;
      const safety = dto.safetyImpact ?? 2;
      const infrastructure = dto.infrastructureImpact ?? 2;
      const result = await queryRunner.query(
        `INSERT INTO complaints(reference,reporter_id,title,description,additional_details,landmark,category,category_confirmed,location,severity,safety_impact,infrastructure_impact,ai_status,idempotency_key)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,ST_SetSRID(ST_MakePoint($9,$10),4326)::geography,$11,$12,$13,'queued',$14)
         RETURNING id,reference,status,category,created_at AS "createdAt",ai_status AS "aiStatus"`,
        [reference, user.id, dto.title.trim(), dto.description.trim(), dto.additionalDetails?.trim() || null, dto.landmark?.trim() || null,
          dto.category, dto.categoryConfirmed ?? false, dto.longitude, dto.latitude, severity, safety, infrastructure, idempotencyKey],
      );
      const complaint = result[0];
      for (let index = 0; index < processed.length; index += 1) {
        const image = processed[index];
        await queryRunner.query(
          `INSERT INTO complaint_images(complaint_id,uploader_id,storage_key,media_role,content_type,byte_size,sha256,sha256_checked_at) VALUES($1,$2,$3,'report','image/jpeg',$4,$5,now())`,
          [complaint.id, user.id, image.storageKey, image.buffer.length, this.sha256(image.buffer)],
        );
      }
      await queryRunner.query('INSERT INTO complaint_status_history(complaint_id,new_status,actor_id,note) VALUES($1,$2,$3,$4)', [complaint.id, 'submitted', user.id, 'Report submitted by citizen.']);
      await queryRunner.query('INSERT INTO notifications(user_id,complaint_id,kind,title,message) VALUES($1,$2,$3,$4,$5)', [user.id, complaint.id, 'complaint_submitted', 'Report received', `Your report ${reference} has been received and is awaiting review.`]);
      await queryRunner.query(`INSERT INTO notifications(user_id,complaint_id,kind,title,message) SELECT id,$1,'new_complaint','New public issue report',$2 FROM users WHERE role='administrator' AND status='active'`, [complaint.id, `Report ${reference} is ready for municipal review.`]);
      await queryRunner.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES($1,$2,$3,$4)', [user.id, 'complaint.created', 'complaint', complaint.id]);
      await queryRunner.commitTransaction();
      setTimeout(() => this.drainQueue(), 50);
      return { ...complaint, imageCount: processed.length, aiStatus: 'queued', message: 'Your report is saved. AI analysis will appear when processing finishes.' };
    } catch (error) {
      if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
      await Promise.all(processed.map((image) => unlink(join(uploadDir, image.storageKey)).catch(() => undefined)));
      throw error;
    } finally {
      await queryRunner.release().catch(() => undefined);
    }
  }

  async list(user: SessionUser, query: ListComplaintsDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const where: string[] = [];
    const parameters: unknown[] = [];
    if (user.role === 'citizen') {
      parameters.push(user.id);
      where.push(`(c.reporter_id=$${parameters.length} OR EXISTS (SELECT 1 FROM complaint_followers f WHERE f.complaint_id=c.id AND f.user_id=$${parameters.length}))`);
    } else if (user.role === 'field_worker') {
      parameters.push(user.id);
      where.push(`EXISTS (SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$${parameters.length} AND a.status IN ('active','completed'))`);
    }
    if (query.status) { parameters.push(query.status); where.push(`c.status=$${parameters.length}`); }
    if (query.category) { parameters.push(query.category); where.push(`c.category=$${parameters.length}`); }
    if (query.priority) { parameters.push(query.priority); where.push(`c.priority_level=$${parameters.length}`); }
    if (query.search?.trim()) { parameters.push(`%${this.escapeLike(query.search.trim())}%`); where.push(`(c.reference ILIKE $${parameters.length} OR c.title ILIKE $${parameters.length})`); }
    const predicate = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const sort = ['created_at', 'priority_score', 'status'].includes(query.sort ?? '') ? query.sort : 'created_at';
    const direction = query.order === 'ASC' ? 'ASC' : 'DESC';
    parameters.push(limit, (page - 1) * limit);
    const rows = await this.db.query(
      `SELECT c.id,c.reference,c.title,c.category,c.status,c.priority_score AS "priorityScore",c.priority_level AS "priorityLevel",c.ai_status AS "aiStatus",c.created_at AS "createdAt",ST_Y(c.location::geometry) AS latitude,ST_X(c.location::geometry) AS longitude,
       d.deadline_at AS "resolutionDeadline",CASE WHEN d.closed_at IS NOT NULL THEN 'closed' WHEN d.deadline_at<=now() THEN 'overdue' WHEN d.deadline_at<=now()+make_interval(secs=>(p.warning_before_hours*3600)::double precision) THEN 'approaching' ELSE 'on_track' END AS "slaStatus",
       (SELECT count(*)::int FROM complaint_images i WHERE i.complaint_id=c.id) AS "imageCount"
       FROM complaints c LEFT JOIN complaint_deadlines d ON d.complaint_id=c.id LEFT JOIN sla_policies p ON p.priority_level=c.priority_level ${predicate} ORDER BY c.${sort} ${direction} LIMIT $${parameters.length - 1} OFFSET $${parameters.length}`,
      parameters,
    );
    const countRows = await this.db.query(`SELECT count(*)::int AS total FROM complaints c ${predicate}`, parameters.slice(0, parameters.length - 2));
    return { data: rows, pagination: { page, limit, total: countRows[0].total, pages: Math.ceil(countRows[0].total / limit) } };
  }

  async summary(user: SessionUser) {
    let scope=''; const params: unknown[]=[];
    if(user.role==='citizen') { params.push(user.id);scope=`AND (c.reporter_id=$1 OR EXISTS(SELECT 1 FROM complaint_followers f WHERE f.complaint_id=c.id AND f.user_id=$1))`; }
    else if(user.role==='field_worker') { params.push(user.id);scope=`AND EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$1 AND a.status IN ('active','completed'))`; }
    const rows=await this.db.query(`SELECT count(*)::int AS total,count(*) FILTER(WHERE c.status IN ('submitted','under_review','verified'))::int AS pending,count(*) FILTER(WHERE c.status IN ('assigned','in_progress','pending_verification'))::int AS "inProgress",count(*) FILTER(WHERE c.status='resolved')::int AS resolved,count(*) FILTER(WHERE c.priority_level='critical' AND c.status NOT IN ('resolved','rejected','duplicate_linked'))::int AS critical,count(*) FILTER(WHERE c.status='duplicate_linked')::int AS duplicates,count(*) FILTER(WHERE c.status NOT IN ('resolved','rejected','duplicate_linked'))::int AS unresolved FROM complaints c WHERE true ${scope}`,params);
    return rows[0];
  }

  async nearby(user: SessionUser,query: NearbyComplaintsDto) {
    const rows=await this.db.query(`SELECT c.id,c.reference,c.title,c.category,c.status,c.priority_level AS "priorityLevel",c.created_at AS "createdAt",ST_Y(c.location::geometry) AS latitude,ST_X(c.location::geometry) AS longitude,ST_Distance(c.location,ST_SetSRID(ST_MakePoint($2,$1),4326)::geography)::int AS "distanceMeters",EXISTS(SELECT 1 FROM complaint_followers f WHERE f.complaint_id=c.id AND f.user_id=$3) AS "isFollowing" FROM complaints c WHERE c.status NOT IN ('resolved','rejected','duplicate_linked') AND ST_DWithin(c.location,ST_SetSRID(ST_MakePoint($2,$1),4326)::geography,$4) ORDER BY c.priority_score DESC,c.created_at DESC LIMIT 200`,[query.latitude,query.longitude,user.id,query.radius]);
    return {data:rows,radiusMeters:query.radius};
  }

  async get(user: SessionUser, id: string) {
    const rows = await this.db.query(
      `SELECT c.id,c.reference,c.reporter_id AS "reporterId",c.title,c.description,c.additional_details AS "additionalDetails",c.landmark,c.category,c.suggested_category AS "suggestedCategory",c.category_confirmed AS "categoryConfirmed",c.status,c.priority_score AS "priorityScore",c.priority_level AS "priorityLevel",c.priority_breakdown AS "priorityBreakdown",c.ai_status AS "aiStatus",c.ai_model AS "aiModel",c.ai_similarity AS "aiSimilarity",c.ai_explanation AS "aiExplanation",c.ai_alternatives AS "aiAlternatives",c.vision_analysis AS "visionAnalysis",c.priority_override_reason AS "priorityOverrideReason",c.created_at AS "createdAt",c.updated_at AS "updatedAt",c.resolved_at AS "resolvedAt",ST_Y(c.location::geometry) AS latitude,ST_X(c.location::geometry) AS longitude,
       d.deadline_at AS "resolutionDeadline",CASE WHEN d.closed_at IS NOT NULL THEN 'closed' WHEN d.deadline_at<=now() THEN 'overdue' WHEN d.deadline_at<=now()+make_interval(secs=>(p.warning_before_hours*3600)::double precision) THEN 'approaching' ELSE 'on_track' END AS "slaStatus",p.target_hours AS "slaTargetHours",d.extension_count AS "slaExtensionCount",CASE WHEN $3='administrator' THEN d.last_extension_reason ELSE NULL END AS "slaExtensionReason",
       EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$2 AND a.status IN ('active','completed')) AS "isAssigned",
       EXISTS(SELECT 1 FROM complaint_followers f WHERE f.complaint_id=c.id AND f.user_id=$2) AS "isFollower"
       FROM complaints c LEFT JOIN complaint_deadlines d ON d.complaint_id=c.id LEFT JOIN sla_policies p ON p.priority_level=c.priority_level WHERE c.id=$1`, [id, user.id, user.role]);
    const complaint = rows[0];
    if (!complaint) throw new NotFoundException('Complaint not found.');
    const isOwner = complaint.reporterId === user.id;
    const isAssigned = user.role === 'field_worker' && complaint.isAssigned;
    const isFollower = complaint.isFollower;
    if (user.role === 'citizen' && !isOwner && !isFollower) throw new ForbiddenException('You can only access reports you submitted or follow.');
    if (user.role === 'field_worker' && !isAssigned) throw new ForbiddenException('This complaint is not assigned to you.');
    const [timeline, images, duplicates, assignments] = await Promise.all([
      this.db.query(`SELECT h.previous_status AS "previousStatus",h.new_status AS "newStatus",h.note,h.created_at AS "createdAt",u.full_name AS "actorName" FROM complaint_status_history h LEFT JOIN users u ON u.id=h.actor_id WHERE h.complaint_id=$1 ORDER BY h.created_at`, [id]),
      this.db.query(`SELECT i.id,i.media_role AS "role",i.content_type AS "contentType",i.created_at AS "createdAt",e.review_decision AS "reviewDecision",e.review_note AS "reviewNote",i.sha256,(SELECT count(*)::int FROM complaint_images reused WHERE reused.sha256=i.sha256 AND i.sha256 IS NOT NULL) AS "reuseCount" FROM complaint_images i LEFT JOIN resolution_evidence e ON e.image_id=i.id WHERE i.complaint_id=$1 ORDER BY i.created_at`, [id]),
      this.db.query(`SELECT d.id,d.score,d.factors,d.decision,c2.id AS "complaintId",c2.reference,c2.title,c2.category,c2.status,c2.priority_level AS "priorityLevel",ST_Distance(c.location,c2.location)::int AS "distanceMeters" FROM duplicate_candidates d JOIN complaints c ON c.id=d.complaint_id JOIN complaints c2 ON c2.id=d.candidate_id WHERE d.complaint_id=$1 ORDER BY d.score DESC`, [id]),
      user.role === 'administrator' || user.role === 'field_worker'
        ? this.db.query(`SELECT a.id,a.worker_id AS "workerId",u.full_name AS "workerName",a.status,a.assigned_at AS "assignedAt",a.accepted_at AS "acceptedAt",a.recommendation FROM assignments a JOIN users u ON u.id=a.worker_id WHERE a.complaint_id=$1 ORDER BY a.assigned_at DESC`, [id])
        : Promise.resolve([]),
    ]);
    const activeAssignment = (assignments as Array<Record<string, unknown>>).find((assignment) => assignment.workerId === user.id && assignment.status === 'active');
    const maySeeEvidence = user.role === 'administrator' || isOwner || Boolean(isAssigned);
    return {
      ...complaint,
      description: user.role === 'citizen' && !isOwner ? undefined : complaint.description,
      additionalDetails: user.role === 'citizen' && !isOwner ? undefined : complaint.additionalDetails,
      images: maySeeEvidence ? images.map((image: Record<string, unknown>) => ({
        id: image.id, role: image.role, contentType: image.contentType, createdAt: image.createdAt,
        reviewDecision: image.reviewDecision, reviewNote: image.reviewNote,
        ...(user.role === 'administrator' ? { sha256: image.sha256, reuseCount: Number(image.reuseCount ?? 0) } : {}),
        url: `/api/v1/complaints/${id}/images/${image.id}`,
      })) : [],
      timeline,
      duplicateCandidates: duplicates.map((item: Record<string, unknown>) => ({ ...item, factors: item.factors })),
      assignments,
      permissions: { canEdit: user.role === 'administrator' || isOwner, canUpdateProgress: Boolean(activeAssignment), canAccept: Boolean(activeAssignment && !activeAssignment.acceptedAt), canReview: user.role === 'administrator', canMessage: user.role==='administrator'||isOwner||Boolean(isAssigned) },
    };
  }

  async eventSnapshot(user: SessionUser,id: string) {
    const rows=await this.db.query(`SELECT c.status,c.updated_at AS "updatedAt",c.reporter_id AS "reporterId",
      EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$2 AND a.status IN ('active','completed')) AS assigned,
      EXISTS(SELECT 1 FROM complaint_followers f WHERE f.complaint_id=c.id AND f.user_id=$2) AS follower,
      GREATEST(c.updated_at,COALESCE((SELECT max(h.created_at) FROM complaint_status_history h WHERE h.complaint_id=c.id),c.created_at),
        COALESCE((SELECT max(m.created_at) FROM complaint_messages m WHERE m.complaint_id=c.id),c.created_at),
        COALESCE((SELECT max(p.created_at) FROM progress_updates p WHERE p.complaint_id=c.id),c.created_at)) AS "activityAt"
      FROM complaints c WHERE c.id=$1`,[id,user.id]);
    const row=rows[0];
    if(!row)throw new NotFoundException('Complaint not found.');
    if(user.role==='citizen'&&row.reporterId!==user.id&&!row.follower)throw new ForbiddenException('You can only subscribe to reports you submitted or follow.');
    if(user.role==='field_worker'&&!row.assigned)throw new ForbiddenException('This complaint is not assigned to you.');
    return {status:row.status,updatedAt:row.updatedAt,activityAt:row.activityAt};
  }

  async image(user: SessionUser, complaintId: string, imageId: string): Promise<{ path: string; contentType: string }> {
    const rows = await this.db.query(
      `SELECT i.storage_key AS "storageKey",i.content_type AS "contentType",c.reporter_id AS "reporterId",
        EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$3 AND a.status IN ('active','completed')) AS "isAssigned"
       FROM complaint_images i JOIN complaints c ON c.id=i.complaint_id WHERE c.id=$1 AND i.id=$2`, [complaintId, imageId, user.id]);
    if (!rows[0]) throw new NotFoundException('Image not found.');
    const authorized = user.role === 'administrator' || rows[0].reporterId === user.id || (user.role === 'field_worker' && rows[0].isAssigned);
    if (!authorized) throw new ForbiddenException('You are not authorized to view this evidence.');
    return { path: join(this.uploadDir(), rows[0].storageKey), contentType: rows[0].contentType };
  }

  async updateStatus(user: SessionUser, id: string, dto: StatusUpdateDto) {
    const rows = await this.db.query('SELECT id,reference,reporter_id AS "reporterId",status FROM complaints WHERE id=$1', [id]);
    const complaint = rows[0];
    if (!complaint) throw new NotFoundException('Complaint not found.');
    if (!canTransition(complaint.status, dto.status)) throw new BadRequestException(`The status cannot change from ${complaint.status} to ${dto.status}.`);
    if (dto.status === 'reopened' && (dto.note?.trim().length ?? 0) < 5) throw new BadRequestException('Add a documented reason before reopening this report.');
    if (dto.status === 'resolved') {
      if (complaint.status !== 'pending_verification') throw new BadRequestException('Only work awaiting verification can be resolved.');
      const evidence = await this.db.query(`SELECT id FROM resolution_evidence WHERE complaint_id=$1 AND review_decision='accepted' LIMIT 1`, [id]);
      if (!evidence.length) throw new BadRequestException('Verify completion evidence before resolving this complaint.');
    }
    await this.setStatus(id, user.id, complaint.status, dto.status, dto.note ?? null);
    const updates:Record<string,{title:string;message:string}>={
      under_review:{title:'Report under review',message:`Report ${complaint.reference} is being reviewed by the municipal team.`},
      verified:{title:'Report verified',message:`Report ${complaint.reference} has been verified.`},
      rejected:{title:'Report not accepted',message:`Report ${complaint.reference} was not accepted. Review the timeline for the municipal note.`},
      resolved:{title:'Issue resolved',message:`Report ${complaint.reference} is resolved. Please review the completion and share feedback.`},
      reopened:{title:'Issue reopened',message:`Report ${complaint.reference} has been reopened for another review.`},
      duplicate_linked:{title:'Related report linked',message:`Report ${complaint.reference} was linked to a related issue.`},
    };
    const update=updates[dto.status];
    if(update)await this.notify(complaint.reporterId,id,`complaint_${dto.status}`,update.title,update.message);
    return this.get(user, id);
  }

  async updateProgress(user: SessionUser, id: string, dto: ProgressDto, files: Express.Multer.File[]) {
    const rows = await this.db.query(`SELECT c.status,c.reference,c.reporter_id AS "reporterId",EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$2 AND a.status='active') AS assigned,(SELECT a.accepted_at FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$2 AND a.status='active' ORDER BY a.assigned_at DESC LIMIT 1) AS "acceptedAt" FROM complaints c WHERE c.id=$1`, [id, user.id]);
    if (!rows[0]) throw new NotFoundException('Complaint not found.');
    if (!rows[0].assigned) throw new ForbiddenException('This task is not assigned to you.');
    if (!rows[0].acceptedAt) throw new BadRequestException('Accept this assignment before posting work progress.');
    if (dto.evidenceRole === 'after' && dto.status !== 'pending_verification') throw new BadRequestException('After-repair evidence can only be submitted for verification.');
    if (dto.status === 'pending_verification' && !files?.length) throw new BadRequestException('Add at least one completion photograph before requesting verification.');
    if (files.length > 5) throw new BadRequestException('Upload no more than five photographs.');
    const previous = rows[0].status as ComplaintStatus;
    if (!canTransition(previous, dto.status)) throw new BadRequestException(`The status cannot change from ${previous} to ${dto.status}.`);
    const processed = files?.length ? await Promise.all(files.map((file) => this.processUpload(file))) : [];
    const dir = this.uploadDir();
    await mkdir(dir, { recursive: true });
    for (const image of processed) await writeFile(join(dir, image.storageKey), image.buffer, { flag: 'wx', mode: 0o600 });
    const queryRunner = this.db.createQueryRunner();
    await queryRunner.connect(); await queryRunner.startTransaction();
    try {
      for (const image of processed) {
        const role = dto.status === 'pending_verification' ? 'after' : dto.evidenceRole ?? 'progress';
        const inserted = await queryRunner.query(`INSERT INTO complaint_images(complaint_id,uploader_id,storage_key,media_role,content_type,byte_size,sha256,sha256_checked_at) VALUES($1,$2,$3,$4,'image/jpeg',$5,$6,now()) RETURNING id`, [id,user.id,image.storageKey,role,image.buffer.length,this.sha256(image.buffer)]);
        if (role === 'after') await queryRunner.query('INSERT INTO resolution_evidence(complaint_id,image_id,submitted_by,note) VALUES($1,$2,$3,$4)', [id,inserted[0].id,user.id,dto.note]);
      }
      await queryRunner.query('INSERT INTO progress_updates(complaint_id,worker_id,status,note) VALUES($1,$2,$3,$4)', [id,user.id,dto.status,dto.note]);
      await queryRunner.query('UPDATE complaints SET status=$2,updated_at=now() WHERE id=$1', [id,dto.status]);
      await queryRunner.query('INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,$2,$3,$4,$5)', [id,previous,dto.status,user.id,dto.note]);
      await queryRunner.query('INSERT INTO notifications(user_id,complaint_id,kind,title,message) SELECT id,$1,$2,$3,$4 FROM users WHERE role=\'administrator\' AND status=\'active\'', [id,`worker_${dto.status}`,dto.status==='pending_verification'?'Work ready for verification':'Work progress updated',`Report ${rows[0].reference}: ${dto.note}`]);
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      await Promise.all(processed.map((image) => unlink(join(dir,image.storageKey)).catch(() => undefined)));
      throw error;
    } finally { await queryRunner.release(); }
    await this.audit(user.id, 'complaint.progress_updated', 'complaint', id, { status: dto.status });
    await this.notify(rows[0].reporterId,id,`worker_${dto.status}`,dto.status==='pending_verification'?'Work submitted for verification':'Field work updated',`Report ${rows[0].reference}: ${dto.note}`);
    return this.get(user, id);
  }

  async reviewEvidence(user: SessionUser,id: string,imageId: string,decision: 'accepted'|'rejected',reason: string) {
    const rows=await this.db.query(`SELECT c.status,c.reporter_id AS "reporterId",c.reference,e.submitted_by AS "workerId" FROM resolution_evidence e JOIN complaints c ON c.id=e.complaint_id WHERE c.id=$1 AND e.image_id=$2`,[id,imageId]);
    const evidence=rows[0];
    if(!evidence)throw new NotFoundException('Completion evidence not found.');
    if(evidence.status!=='pending_verification')throw new BadRequestException('Completion evidence can only be reviewed while the report awaits verification.');
    if(decision==='accepted'){
      await this.db.query(`UPDATE resolution_evidence SET review_decision='accepted',review_note=$3,verified_by=$4,verified_at=now() WHERE complaint_id=$1 AND image_id=$2`,[id,imageId,reason,user.id]);
    }else{
      await this.db.transaction(async(manager)=>{
        await manager.query(`UPDATE resolution_evidence SET review_decision='rejected',review_note=$3,verified_by=NULL,verified_at=NULL WHERE complaint_id=$1 AND image_id=$2`,[id,imageId,reason]);
        await manager.query(`UPDATE complaints SET status='in_progress',updated_at=now() WHERE id=$1`,[id]);
        await manager.query(`INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,'pending_verification','in_progress',$2,$3)`,[id,user.id,`Completion evidence rejected: ${reason}`]);
      });
    }
    await this.audit(user.id,`complaint.evidence_${decision}`,'complaint',id,{imageId,reason});
    await this.notify(evidence.reporterId,id,`evidence_${decision}`,decision==='accepted'?'Completion evidence accepted':'Updated completion evidence requested',decision==='accepted'?`Completion evidence for report ${evidence.reference} was reviewed.`:`Report ${evidence.reference}: the municipal team requested updated completion evidence. ${reason}`);
    if(evidence.workerId)await this.notify(evidence.workerId,id,`evidence_${decision}`,decision==='accepted'?'Completion evidence accepted':'Updated completion evidence requested',decision==='accepted'?`Your completion evidence for report ${evidence.reference} was accepted.`:`Report ${evidence.reference}: please review the note and submit updated completion evidence. ${reason}`);
    return {decision,updated:true};
  }

  async assign(user: SessionUser, id: string, dto: AssignmentDto) {
    const complaintRows = await this.db.query('SELECT id,reference,category,status,reporter_id AS "reporterId" FROM complaints WHERE id=$1', [id]);
    const complaint = complaintRows[0];
    if (!complaint) throw new NotFoundException('Complaint not found.');
    const workerRows = await this.db.query(`SELECT u.id,u.full_name AS "fullName",u.department_id AS "departmentId",w.specializations,w.availability,w.max_active_tasks,(SELECT count(*)::int FROM assignments a WHERE a.worker_id=u.id AND a.status='active') AS workload,(SELECT ic.department_id FROM issue_categories ic WHERE ic.key=$2) AS "issueDepartment" FROM users u JOIN worker_profiles w ON w.user_id=u.id WHERE u.id=$1 AND u.role='field_worker' AND u.status='active'`, [dto.workerId,complaint.category]);
    const worker = workerRows[0];
    if (!worker) throw new BadRequestException('Select an active field worker.');
    if (worker.availability === 'unavailable' || worker.workload >= worker.max_active_tasks) throw new BadRequestException('This worker is unavailable or at their active task limit.');
    if (!['verified','assigned','reopened','blocked'].includes(complaint.status)) throw new BadRequestException('Verify the complaint before assigning a field worker.');
    const recommendation = this.workerScore(worker);
    const queryRunner = this.db.createQueryRunner(); await queryRunner.connect(); await queryRunner.startTransaction();
    try {
      await queryRunner.query(`UPDATE assignments SET status='cancelled' WHERE complaint_id=$1 AND status='active'`, [id]);
      await queryRunner.query(`INSERT INTO assignments(complaint_id,worker_id,assigned_by,recommendation) VALUES($1,$2,$3,$4::jsonb)`, [id,dto.workerId,user.id,JSON.stringify(recommendation)]);
      if (complaint.status !== 'assigned') await queryRunner.query('UPDATE complaints SET status=\'assigned\',updated_at=now() WHERE id=$1', [id]);
      if (complaint.status !== 'assigned') await queryRunner.query('INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,$2,$3,$4,$5)', [id,complaint.status,'assigned',user.id,dto.note ?? 'Assigned to field worker.']);
      await queryRunner.query('INSERT INTO notifications(user_id,complaint_id,kind,title,message) VALUES($1,$2,$3,$4,$5)', [dto.workerId,id,'task_assigned','New task assigned',`Report ${complaint.reference} has been assigned to you.`]);
      await queryRunner.query('INSERT INTO notifications(user_id,complaint_id,kind,title,message) VALUES($1,$2,$3,$4,$5)', [complaint.reporterId,id,'complaint_assigned','Field worker assigned',`A field worker has been assigned to report ${complaint.reference}.`]);
      await queryRunner.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5::jsonb)', [user.id,'assignment.created','complaint',id,JSON.stringify({ workerId: dto.workerId, note: dto.note })]);
      await queryRunner.commitTransaction();
    } catch (error) { await queryRunner.rollbackTransaction(); throw error; } finally { await queryRunner.release(); }
    return this.get(user, id);
  }

  async acceptAssignment(user: SessionUser, id: string) {
    const rows = unwrapQueryRows<{acceptedAt:Date}>(await this.db.query(`UPDATE assignments SET accepted_at=COALESCE(accepted_at,now()) WHERE complaint_id=$1 AND worker_id=$2 AND status='active' RETURNING accepted_at AS "acceptedAt"`, [id,user.id]));
    if (!rows[0]) throw new ForbiddenException('This active task is not assigned to you.');
    await this.audit(user.id,'assignment.accepted','complaint',id);
    return { accepted: true, acceptedAt: rows[0].acceptedAt };
  }

  async workerRecommendations(id: string) {
    const complaint = (await this.db.query(`SELECT c.category,c.priority_score AS "priorityScore",ST_X(c.location::geometry) AS longitude,ST_Y(c.location::geometry) AS latitude,ic.department_id AS "departmentId" FROM complaints c JOIN issue_categories ic ON ic.key=c.category WHERE c.id=$1`, [id]))[0];
    if (!complaint) throw new NotFoundException('Complaint not found.');
    const workers = await this.db.query(`SELECT u.id,u.full_name AS "fullName",u.department_id AS "departmentId",w.specializations,w.service_area,w.availability,w.max_active_tasks,(SELECT count(*)::int FROM assignments a WHERE a.worker_id=u.id AND a.status='active') AS workload FROM users u JOIN worker_profiles w ON w.user_id=u.id WHERE u.role='field_worker' AND u.status='active' ORDER BY workload ASC`);
    return workers.map((worker: Record<string, unknown>) => ({ ...worker, ...this.workerScore({ ...worker, category: complaint.category, issueDepartment: complaint.departmentId }), eligible: worker.availability !== 'unavailable' && Number(worker.workload) < Number(worker.max_active_tasks) }))
      .sort((a: Record<string, unknown>, b: Record<string, unknown>) => Number(b.score) - Number(a.score));
  }

  async overridePriority(user: SessionUser, id: string, dto: PriorityOverrideDto) {
    const rows = await this.db.query('SELECT priority_score AS score,reference FROM complaints WHERE id=$1', [id]);
    if (!rows[0]) throw new NotFoundException('Complaint not found.');
    const level = priorityLevel(dto.score);
    const queryRunner = this.db.createQueryRunner(); await queryRunner.connect(); await queryRunner.startTransaction();
    try {
      await queryRunner.query('UPDATE complaints SET priority_score=$2,priority_level=$3,priority_override_reason=$4,updated_at=now() WHERE id=$1', [id,dto.score,level,dto.reason.trim()]);
      await queryRunner.query('INSERT INTO priority_history(complaint_id,old_score,new_score,breakdown,changed_by,reason) VALUES($1,$2,$3,$4::jsonb,$5,$6)', [id,rows[0].score,dto.score,JSON.stringify({ administratorOverride: true }),user.id,dto.reason.trim()]);
      await queryRunner.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5::jsonb)', [user.id,'priority.overridden','complaint',id,JSON.stringify({ oldScore: rows[0].score,newScore: dto.score,reason: dto.reason.trim() })]);
      await queryRunner.query(`INSERT INTO notifications(user_id,complaint_id,kind,title,message) SELECT reporter_id,id,'priority_changed','Priority updated',$2 FROM complaints WHERE id=$1`, [id,`Priority for report ${rows[0].reference} was reviewed by the municipal team.`]);
      await queryRunner.commitTransaction();
    } catch (error) { await queryRunner.rollbackTransaction(); throw error; } finally { await queryRunner.release(); }
    return { score: dto.score, level, reason: dto.reason.trim() };
  }

  async correctCategory(user: SessionUser,id: string,category: IssueCategory,reason: string) {
    const rows=await this.db.query(`SELECT c.category,c.reference,c.reporter_id AS "reporterId",c.severity,c.safety_impact AS "safetyImpact",c.infrastructure_impact AS "infrastructureImpact",c.created_at AS "createdAt",c.priority_score AS "oldScore",
      (SELECT count(*)::int FROM complaint_relationships r JOIN complaints linked ON linked.id=r.source_id WHERE r.canonical_id=c.id AND r.relationship='duplicate_of' AND r.active=true AND linked.status='duplicate_linked') AS "verifiedReports"
      FROM complaints c WHERE c.id=$1`,[id]);
    const complaint=rows[0];if(!complaint)throw new NotFoundException('Complaint not found.');
    const calculation=await this.priority.calculate(category,Number(complaint.severity),Number(complaint.safetyImpact),Number(complaint.infrastructureImpact),Number(complaint.verifiedReports),new Date(complaint.createdAt));
    await this.db.transaction(async(manager)=>{
      await manager.query('UPDATE complaints SET category=$2,category_confirmed=true,priority_score=$3,priority_level=$4,priority_breakdown=$5::jsonb,priority_override_reason=NULL,updated_at=now() WHERE id=$1',[id,category,calculation.score,calculation.level,JSON.stringify(calculation.breakdown)]);
      await manager.query('INSERT INTO priority_history(complaint_id,old_score,new_score,breakdown,changed_by,reason) VALUES($1,$2,$3,$4::jsonb,$5,$6)',[id,complaint.oldScore,calculation.score,JSON.stringify(calculation.breakdown),user.id,`Category corrected to ${category}: ${reason.trim()}`]);
      await manager.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'complaint.category_corrected','complaint',$2,$3::jsonb)`,[user.id,id,JSON.stringify({previousCategory:complaint.category,category,reason:reason.trim()})]);
    });
    await this.notify(complaint.reporterId,id,'category_corrected','Report category updated',`The category for report ${complaint.reference} was reviewed by municipal staff.`);
    await this.notify(complaint.reporterId,id,'priority_changed','Priority recalculated',`The priority for report ${complaint.reference} was recalculated using the reviewed category.`);
    return this.get(user,id);
  }

  async reviewDuplicate(user: SessionUser, id: string, candidateId: string, decision: 'link' | 'reject' | 'reopen', reason: string) {
    if (reason.trim().length < 5) throw new BadRequestException('Add a review reason of at least five characters.');
    const rows = await this.db.query(`SELECT d.id,d.decision,d.score,c.reference,c.reporter_id AS "reporterId",c.status,c2.reference AS "candidateReference",c2.reporter_id AS "candidateReporterId",c2.status AS "candidateStatus",c2.created_at AS "candidateCreated" FROM duplicate_candidates d JOIN complaints c ON c.id=d.complaint_id JOIN complaints c2 ON c2.id=d.candidate_id WHERE d.complaint_id=$1 AND d.candidate_id=$2`, [id,candidateId]);
    const pair = rows[0];
    if (!pair) throw new NotFoundException('Duplicate suggestion not found.');
    const qr = this.db.createQueryRunner(); await qr.connect(); await qr.startTransaction();
    try {
      if (decision === 'link') {
        if (pair.decision !== 'pending') throw new BadRequestException('This duplicate suggestion has already been reviewed.');
        await qr.query(`UPDATE duplicate_candidates SET decision='linked',reviewed_by=$3,reviewed_at=now() WHERE complaint_id=$1 AND candidate_id=$2`, [id,candidateId,user.id]);
        await qr.query(`INSERT INTO complaint_relationships(source_id,canonical_id,relationship,created_by,reason) VALUES($1,$2,'duplicate_of',$3,$4)`, [id,candidateId,user.id,reason.trim()]);
        await qr.query(`UPDATE complaints SET status='duplicate_linked',merged_into_id=$2,updated_at=now() WHERE id=$1`, [id,candidateId]);
        await qr.query(`INSERT INTO complaint_followers(complaint_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [candidateId,pair.reporterId]);
        await qr.query(`INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,$2,'duplicate_linked',$3,$4)`, [id,pair.status,user.id,reason.trim()]);
      } else if (decision === 'reject') {
        if (pair.decision !== 'pending') throw new BadRequestException('This duplicate suggestion has already been reviewed.');
        await qr.query(`UPDATE duplicate_candidates SET decision='rejected',reviewed_by=$3,reviewed_at=now(),factors=factors || jsonb_build_object('reviewReason',$4::text) WHERE complaint_id=$1 AND candidate_id=$2`, [id,candidateId,user.id,reason.trim()]);
      } else {
        if (pair.decision !== 'linked') throw new BadRequestException('Only a confirmed duplicate relationship can be reopened.');
        await qr.query(`UPDATE duplicate_candidates SET decision='reopened',reviewed_by=$3,reviewed_at=now() WHERE complaint_id=$1 AND candidate_id=$2`, [id,candidateId,user.id]);
        await qr.query(`UPDATE complaint_relationships SET active=false WHERE source_id=$1 AND canonical_id=$2 AND active=true`, [id,candidateId]);
        await qr.query(`UPDATE complaints SET status='under_review',merged_into_id=NULL,updated_at=now() WHERE id=$1`, [id]);
        await qr.query(`INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,'duplicate_linked','under_review',$2,$3)`, [id,user.id,reason.trim()]);
      }
      await qr.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,$2,'complaint',$3,$4::jsonb)`, [user.id,`duplicate.${decision}`,id,JSON.stringify({ candidateId,reason: reason.trim() })]);
      await qr.commitTransaction();
    } catch (error) { await qr.rollbackTransaction(); throw error; } finally { await qr.release(); }
    if (decision === 'link') {
      await this.notify(pair.reporterId,candidateId,'duplicate_linked','Related report linked',`Report ${pair.reference} has been linked to ${pair.candidateReference}. You can follow the existing report.`);
      await this.notify(pair.candidateReporterId,candidateId,'duplicate_linked','A related report was linked',`Another report has been linked to ${pair.candidateReference}. The original report and its history are preserved.`);
      await this.recalculateLinkedPriority(candidateId,user.id,'An administrator confirmed a related report.');
    } else if (decision === 'reopen') {
      await this.recalculateLinkedPriority(candidateId,user.id,'An administrator reopened a linked duplicate report.');
      await this.notify(pair.reporterId,id,'duplicate_reopened','Report separated from a linked issue',`Report ${pair.reference} was reopened for separate municipal review.`);
    }
    return this.get(user, id);
  }

  async follow(user: SessionUser, id: string, follow: boolean) {
    const rows = await this.db.query('SELECT id,reference,status FROM complaints WHERE id=$1', [id]);
    if (!rows[0]) throw new NotFoundException('Complaint not found.');
    if (follow) {
      await this.db.query(`INSERT INTO complaint_followers(complaint_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [id,user.id]);
    } else {
      await this.db.query('DELETE FROM complaint_followers WHERE complaint_id=$1 AND user_id=$2', [id,user.id]);
    }
    return { complaintId: id, following: follow };
  }

  async feedback(user: SessionUser, id: string, dto: FeedbackDto) {
    const complaint = await this.db.query('SELECT reporter_id AS "reporterId",status FROM complaints WHERE id=$1', [id]);
    if (!complaint[0]) throw new NotFoundException('Complaint not found.');
    if (complaint[0].reporterId !== user.id) throw new ForbiddenException('Only the report owner can leave resolution feedback.');
    if (!['resolved','reopened'].includes(complaint[0].status)) throw new BadRequestException('Feedback is available after a resolution attempt.');
    await this.db.query(`INSERT INTO feedback(complaint_id,user_id,rating,unresolved,comment) VALUES($1,$2,$3,$4,$5) ON CONFLICT(complaint_id,user_id) DO UPDATE SET rating=EXCLUDED.rating,unresolved=EXCLUDED.unresolved,comment=EXCLUDED.comment`, [id,user.id,dto.rating,dto.unresolved ?? false,dto.comment?.trim() || null]);
    if (dto.unresolved && complaint[0].status === 'resolved') await this.reopenByCitizen(user,id,dto.comment?.trim() || 'Citizen reported that the issue remains unresolved.');
    return { saved: true, reopened: Boolean(dto.unresolved) };
  }

  async reopenByCitizen(user: SessionUser, id: string, reason: string) {
    const rows = await this.db.query('SELECT status,reporter_id AS "reporterId",reference FROM complaints WHERE id=$1', [id]);
    if (!rows[0]) throw new NotFoundException('Complaint not found.');
    if (rows[0].reporterId !== user.id) throw new ForbiddenException();
    if (rows[0].status !== 'resolved') throw new BadRequestException('Only a resolved report can be reopened.');
    await this.setStatus(id,user.id,'resolved','reopened',reason);
    return this.get(user,id);
  }

  async retryAi(user: SessionUser, id: string) {
    const rows = unwrapQueryRows<{id:string}>(await this.db.query("UPDATE complaints SET ai_status='queued',ai_attempts=0 WHERE id=$1 AND ai_status IN ('manual_review','failed') RETURNING id", [id]));
    if (!rows[0]) throw new BadRequestException('Only reports awaiting manual review or with failed analysis can be retried.');
    await this.audit(user.id,'ai.retry_requested','complaint',id);
    setTimeout(() => this.drainQueue(), 50);
    return { aiStatus: 'queued', message: 'AI processing has been queued.' };
  }

  private async processUpload(file: Express.Multer.File): Promise<ProcessedImage> {
    if (!file?.buffer || file.size > 10 * 1024 * 1024) throw new BadRequestException('Each image must be 10 MB or smaller.');
    try {
      const input = sharp(file.buffer, { limitInputPixels: 40_000_000, failOn: 'error' });
      const meta = await input.metadata();
      if (!meta.width || !meta.height || !['jpeg','png','webp'].includes(meta.format ?? '')) throw new BadRequestException('Upload a valid JPEG, PNG or WebP image.');
      if (meta.width < 16 || meta.height < 16) throw new BadRequestException('Image dimensions must be at least 16 by 16 pixels.');
      const output = await input.rotate().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      const storageKey = `${randomUUID()}.jpg`;
      return { storageKey, contentType: 'image/jpeg', buffer: output.data, width: output.info.width, height: output.info.height };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('The uploaded file could not be decoded as a supported image.');
    }
  }

  private async drainQueue(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      for (;;) {
        const rows = unwrapQueryRows<Record<string, unknown>>(await this.db.query(`UPDATE complaints SET ai_status='processing',ai_attempts=ai_attempts+1 WHERE id=(SELECT id FROM complaints WHERE ai_status='queued' AND ai_attempts<3 ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,title,description,category,category_confirmed,reporter_id AS "reporterId",severity,safety_impact AS "safetyImpact",infrastructure_impact AS "infrastructureImpact",created_at AS "createdAt",ST_X(location::geometry) AS longitude,ST_Y(location::geometry) AS latitude`));
        const complaint = rows[0];
        if (!complaint) break;
        try { await this.processComplaint(complaint); }
        catch (error) {
          this.logger.warn(`AI analysis failed for complaint ${complaint.id}: ${this.message(error)}`);
          await this.db.query("UPDATE complaints SET ai_status='manual_review',ai_explanation=$2,updated_at=now() WHERE id=$1", [complaint.id,'AI analysis could not complete. A municipal reviewer can assign the category manually.']);
        }
      }
      await this.db.query("UPDATE complaints SET ai_status='failed',ai_explanation='AI retry limit reached. Manual review is required.' WHERE ai_status='queued' AND ai_attempts>=3");
    } catch (error) { this.logger.error(`AI queue processing error: ${this.message(error)}`); }
    finally { this.processing = false; }
  }

  private async processComplaint(c: Record<string, unknown>): Promise<void> {
    const classify = await this.aiJson<AiClassification>('/classify', { title: c.title, description: c.description }, 180_000);
    if (!ISSUE_CATEGORIES.includes(classify.category)) throw new Error('AI service returned an unknown category.');
    const images = await this.db.query('SELECT id,storage_key AS "storageKey" FROM complaint_images WHERE complaint_id=$1 ORDER BY created_at LIMIT 1', [c.id]);
    let vision: Record<string, unknown> = {};
    let imageHash: string | null = null;
    if (images[0]) {
      try {
        const buffer = await readFile(join(this.uploadDir(), images[0].storageKey));
        vision = await this.aiMultipart('/image-analysis', 'file', buffer, 30_000);
        imageHash = typeof vision.image_hash === 'string' ? vision.image_hash : null;
        await this.db.query('UPDATE complaint_images SET perceptual_hash=$2,image_analysis=$3::jsonb WHERE id=$1', [images[0].id,imageHash,JSON.stringify(vision)]);
      } catch (error) {
        vision = { status: 'unavailable', explanation: 'Image quality analysis is currently unavailable.' };
        this.logger.warn(`Image analysis unavailable for ${String(c.id)}: ${this.message(error)}`);
      }
    }
    const category = c.category_confirmed ? c.category : classify.category;
    const result = await this.priority.calculate(category as IssueCategory,Number(c.severity),Number(c.safetyImpact),Number(c.infrastructureImpact),0,new Date(c.createdAt as string));
    await this.db.transaction(async (manager) => {
      await manager.query(`UPDATE complaints SET suggested_category=$2,category=$3,ai_status=$4,ai_model=$5,ai_similarity=$6,ai_explanation=$7,ai_alternatives=$8::jsonb,vision_analysis=$9::jsonb,priority_score=$10,priority_level=$11,priority_breakdown=$12::jsonb,updated_at=now() WHERE id=$1`, [c.id,classify.category,category,classify.processing_status,classify.model,classify.similarity,classify.explanation,JSON.stringify(classify.alternatives),JSON.stringify(vision),result.score,result.level,JSON.stringify(result.breakdown)]);
      await manager.query('INSERT INTO ai_analysis_results(complaint_id,analysis_type,model_name,result) VALUES($1,$2,$3,$4::jsonb)', [c.id,'classification',classify.model,JSON.stringify(classify)]);
      await manager.query('INSERT INTO ai_analysis_results(complaint_id,analysis_type,model_name,result) VALUES($1,$2,$3,$4::jsonb)', [c.id,'vision',String(vision.model ?? 'OpenCV analysis'),JSON.stringify(vision)]);
      await manager.query('INSERT INTO priority_history(complaint_id,old_score,new_score,breakdown,reason) VALUES($1,0,$2,$3::jsonb,$4)', [c.id,result.score,JSON.stringify(result.breakdown),'Initial transparent priority calculation.']);
      if (classify.low_confidence) await manager.query("UPDATE complaints SET ai_status='manual_review' WHERE id=$1", [c.id]);
    });
    await this.detectDuplicates(c as Record<string, unknown>, classify);
    await this.notify(String(c.reporterId),String(c.id),'ai_analysis_ready','Issue analysis ready',`AI analysis for your report is ready. Review the suggested category and priority.`);
  }

  private async detectDuplicates(current: Record<string, unknown>, classification: AiClassification): Promise<void> {
    const radius = Number(this.config.get('DUPLICATE_RADIUS_METERS', 1000));
    const candidates = await this.db.query(
      `SELECT c.id,c.reference,c.title,c.description,c.category,c.status,c.created_at AS "createdAt",c.priority_level AS "priorityLevel",ST_Distance(c.location,ST_SetSRID(ST_MakePoint($2,$3),4326)::geography)::float AS distance,
       (SELECT perceptual_hash FROM complaint_images i WHERE i.complaint_id=c.id AND perceptual_hash IS NOT NULL ORDER BY created_at LIMIT 1) AS "imageHash"
       FROM complaints c WHERE c.id<>$1 AND c.status NOT IN ('resolved','rejected','duplicate_linked') AND c.created_at >= $5::timestamptz - interval '90 days' AND ST_DWithin(c.location,ST_SetSRID(ST_MakePoint($2,$3),4326)::geography,$4) ORDER BY distance LIMIT 30`,
      [current.id,current.longitude,current.latitude,radius,current.createdAt],
    );
    const currentHashRow = await this.db.query('SELECT perceptual_hash FROM complaint_images WHERE complaint_id=$1 AND perceptual_hash IS NOT NULL ORDER BY created_at LIMIT 1', [current.id]);
    for (const candidate of candidates) {
      let semantic: number;
      try {
        const result = await this.aiJson<{ similarity: number }>('/similarity', { text_a: `${current.title}. ${current.description}`, text_b: `${candidate.title}. ${candidate.description}` }, 15_000);
        semantic = Math.max(0, Math.min(1, result.similarity));
      } catch { continue; }
      const sameCategory = current.category === candidate.category || classification.category === candidate.category;
      let imageSimilarity: number | null = null;
      if (currentHashRow[0]?.perceptual_hash && candidate.imageHash) {
        const xor = BigInt(`0x${currentHashRow[0].perceptual_hash}`) ^ BigInt(`0x${candidate.imageHash}`);
        let n = xor; let bits = 0; while (n) { bits += Number(n & 1n); n >>= 1n; }
        imageSimilarity = 1 - bits / 64;
      }
      const daysApart = Math.abs(new Date(String(current.createdAt)).getTime() - new Date(String(candidate.createdAt)).getTime()) / 86_400_000;
      const match = scoreDuplicateMatch({ distanceMeters: Number(candidate.distance), radiusMeters: radius, daysApart, semanticSimilarity: semantic, sameCategory, imageSimilarity });
      if (!match.eligible) continue;
      await this.db.query(`INSERT INTO duplicate_candidates(complaint_id,candidate_id,score,factors) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(complaint_id,candidate_id) DO UPDATE SET score=EXCLUDED.score,factors=EXCLUDED.factors WHERE duplicate_candidates.decision='pending'`, [current.id,candidate.id,match.score,JSON.stringify(match.factors)]);
      await this.db.query(`INSERT INTO ai_analysis_results(complaint_id,analysis_type,model_name,result) VALUES($1,'duplicate',$2,$3::jsonb)`, [current.id,classification.model,JSON.stringify({ candidateId:candidate.id,score:match.score,factors:match.factors })]);
    }
  }

  private async recalculateLinkedPriority(id: string, actorId: string, reason: string): Promise<void> {
    const rows=await this.db.query(`SELECT c.reference,c.reporter_id AS "reporterId",c.category,c.severity,c.safety_impact AS "safetyImpact",c.infrastructure_impact AS "infrastructureImpact",c.created_at AS "createdAt",c.priority_score AS "oldScore",c.priority_override_reason AS "overrideReason",
      (SELECT count(*)::int FROM complaint_relationships r JOIN complaints linked ON linked.id=r.source_id WHERE r.canonical_id=c.id AND r.relationship='duplicate_of' AND r.active=true AND linked.status='duplicate_linked') AS "verifiedReports"
      FROM complaints c WHERE c.id=$1`,[id]);
    const complaint=rows[0];
    if(!complaint||complaint.overrideReason)return;
    const calculation=await this.priority.calculate(complaint.category as IssueCategory,Number(complaint.severity),Number(complaint.safetyImpact),Number(complaint.infrastructureImpact),Number(complaint.verifiedReports),new Date(complaint.createdAt));
    await this.db.transaction(async(manager)=>{
      await manager.query('UPDATE complaints SET priority_score=$2,priority_level=$3,priority_breakdown=$4::jsonb,updated_at=now() WHERE id=$1',[id,calculation.score,calculation.level,JSON.stringify(calculation.breakdown)]);
      await manager.query('INSERT INTO priority_history(complaint_id,old_score,new_score,breakdown,changed_by,reason) VALUES($1,$2,$3,$4::jsonb,$5,$6)',[id,complaint.oldScore,calculation.score,JSON.stringify(calculation.breakdown),actorId,reason]);
      await manager.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'priority.related_reports_changed','complaint',$2,$3::jsonb)`,[actorId,id,JSON.stringify({oldScore:complaint.oldScore,newScore:calculation.score,verifiedReports:complaint.verifiedReports,reason})]);
    });
    await this.notify(complaint.reporterId,id,'priority_changed','Priority recalculated',`The priority for report ${complaint.reference} was recalculated after a duplicate relationship review.`);
  }

  private async aiJson<T>(path: string, body: Record<string, unknown>, timeoutMs: number): Promise<T> {
    const base = this.config.get<string>('AI_SERVICE_URL', 'http://localhost:8000').replace(/\/$/, '');
    const token = this.config.getOrThrow<string>('AI_SERVICE_TOKEN');
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-service-token': token }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      throw new ServiceUnavailableException(`AI service is unavailable: ${this.message(error)}`);
    }
    if (!response.ok) throw new ServiceUnavailableException(`AI service returned ${response.status}.`);
    return response.json() as Promise<T>;
  }

  private async aiMultipart(path: string, field: string, image: Buffer, timeoutMs: number): Promise<Record<string, unknown>> {
    const base = this.config.get<string>('AI_SERVICE_URL', 'http://localhost:8000').replace(/\/$/, '');
    const form = new FormData();
    form.append(field, new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), 'report.jpg');
    const response = await fetch(`${base}${path}`, { method: 'POST', headers: { 'x-service-token': this.config.getOrThrow<string>('AI_SERVICE_TOKEN') }, body: form, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(`AI image analyzer returned ${response.status}`);
    return response.json() as Promise<Record<string, unknown>>;
  }

  private async setStatus(id: string, actorId: string, from: ComplaintStatus, to: ComplaintStatus, note: string | null): Promise<void> {
    await this.db.transaction(async (manager) => {
      await manager.query('UPDATE complaints SET status=$2,updated_at=now(),resolved_at=CASE WHEN $2=\'resolved\' THEN now() WHEN $2=\'reopened\' THEN NULL ELSE resolved_at END WHERE id=$1', [id,to]);
      await manager.query('INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,$2,$3,$4,$5)', [id,from,to,actorId,note]);
      if(to==='resolved'){
        await manager.query(`UPDATE resolution_evidence SET verified_by=$2,verified_at=now() WHERE complaint_id=$1 AND verified_at IS NULL`,[id,actorId]);
        await manager.query(`UPDATE assignments SET status='completed',completed_at=now() WHERE complaint_id=$1 AND status='active'`,[id]);
      }
      await manager.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5::jsonb)', [actorId,'complaint.status_changed','complaint',id,JSON.stringify({ from,to,note })]);
    });
  }

  private async notify(userId: string, complaintId: string, kind: string, title: string, message: string) {
    const rows=await this.db.query(`SELECT u.email,u.full_name AS "fullName",u.email_notifications AS "emailNotifications",COALESCE(p.in_app,true) AS "inApp",COALESCE(p.email,false) AS email FROM users u LEFT JOIN notification_preferences p ON p.user_id=u.id WHERE u.id=$1 AND u.status='active'`,[userId]);
    if(!rows[0])return;
    const user=rows[0];
    if(user.inApp)await this.db.query('INSERT INTO notifications(user_id,complaint_id,kind,title,message) VALUES($1,$2,$3,$4,$5)',[userId,complaintId,kind,title,message]);
    if(user.email&&user.emailNotifications&&user.email) {
      const origin=this.config.get<string>('WEB_ORIGIN','http://localhost:5173').split(',')[0].trim();
      await this.mail.sendNotification(user.email,user.fullName,title,message,`${origin}/complaints/${complaintId}`);
    }
  }

  private async audit(actorId: string, action: string, entityType: string, entityId: string, metadata: Record<string, unknown> = {}) {
    await this.db.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5::jsonb)', [actorId,action,entityType,entityId,JSON.stringify(metadata)]);
  }

  private workerScore(worker: Record<string, unknown>): Record<string, unknown> {
    const departmentMatch = Boolean(worker.departmentId && worker.issueDepartment && worker.departmentId === worker.issueDepartment);
    const specializations = Array.isArray(worker.specializations) ? worker.specializations as string[] : [];
    const specializationMatch = specializations.includes(String(worker.category));
    const workload = Number(worker.workload ?? 0);
    const recommendation = scoreWorkerRecommendation({ departmentMatch, specializationMatch, workload, capacity: Number(worker.max_active_tasks ?? 8), availability: worker.availability as 'available'|'busy'|'unavailable' });
    return { ...recommendation, explanation: `${departmentMatch ? 'Department match; ' : ''}${specializationMatch ? 'category specialization match; ' : ''}${workload} active tasks; ${worker.availability} availability.` };
  }

  private uploadDir(): string { return this.config.get<string>('UPLOAD_DIR', join(process.cwd(),'uploads')); }
  private sha256(value: Buffer): string { return createHash('sha256').update(value).digest('hex'); }
  private reference(): string { return `CS-${new Date().toISOString().slice(2,10).replace(/-/g,'')}-${randomBytes(4).toString('hex').toUpperCase()}`; }
  private escapeLike(value: string): string { return value.replace(/[\\%_]/g, '\\$&'); }
  private message(error: unknown): string { return error instanceof Error ? error.message : 'unknown error'; }
}

