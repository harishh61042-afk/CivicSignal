import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SessionUser, unwrapQueryRows } from '../common';
import { ExtendDeadlineDto, UpdateSlaPolicyDto } from './sla.dto';

type PriorityLevel='critical'|'high'|'medium'|'low';

@Injectable()
export class SlaService implements OnModuleInit,OnModuleDestroy {
  private readonly logger=new Logger(SlaService.name);
  private timer:NodeJS.Timeout|null=null;

  constructor(private readonly db:DataSource){}

  onModuleInit(){
    void this.processEscalations();
    this.timer=setInterval(()=>void this.processEscalations(),60_000);
    this.timer.unref?.();
  }

  onModuleDestroy(){if(this.timer)clearInterval(this.timer);}

  async policies(){
    return this.db.query('SELECT priority_level AS "priorityLevel",target_hours AS "targetHours",warning_before_hours AS "warningBeforeHours",updated_at AS "updatedAt" FROM sla_policies ORDER BY CASE priority_level WHEN \'critical\' THEN 1 WHEN \'high\' THEN 2 WHEN \'medium\' THEN 3 ELSE 4 END');
  }

  async overview(){
    const [counts,deadlines,events]=await Promise.all([
      this.db.query(`SELECT count(*)::int AS "openCount",count(*) FILTER(WHERE d.deadline_at<=now())::int AS "overdueCount",
        count(*) FILTER(WHERE d.deadline_at>now() AND d.deadline_at<=now()+make_interval(secs=>(p.warning_before_hours*3600)::double precision))::int AS "approachingCount"
        FROM complaints c JOIN complaint_deadlines d ON d.complaint_id=c.id JOIN sla_policies p ON p.priority_level=c.priority_level
        WHERE d.closed_at IS NULL AND c.status NOT IN ('resolved','rejected','duplicate_linked')`),
      this.db.query(`SELECT c.id,c.reference,c.title,c.status,c.priority_level AS "priorityLevel",d.started_at AS "startedAt",d.deadline_at AS "deadlineAt",
        d.extension_count AS "extensionCount",d.last_extension_reason AS "lastExtensionReason",p.target_hours AS "targetHours",
        CASE WHEN d.deadline_at<=now() THEN 'overdue' WHEN d.deadline_at<=now()+make_interval(secs=>(p.warning_before_hours*3600)::double precision) THEN 'approaching' ELSE 'on_track' END AS "slaStatus",
        extract(epoch FROM (d.deadline_at-now()))::int AS "secondsRemaining",
        (SELECT u.full_name FROM assignments a JOIN users u ON u.id=a.worker_id WHERE a.complaint_id=c.id AND a.status='active' ORDER BY a.assigned_at DESC LIMIT 1) AS "workerName"
        FROM complaints c JOIN complaint_deadlines d ON d.complaint_id=c.id JOIN sla_policies p ON p.priority_level=c.priority_level
        WHERE d.closed_at IS NULL AND c.status NOT IN ('resolved','rejected','duplicate_linked') ORDER BY d.deadline_at ASC LIMIT 200`),
      this.db.query(`SELECT e.id,e.complaint_id AS "complaintId",c.reference,e.event_type AS "eventType",e.deadline_snapshot AS "deadlineSnapshot",e.previous_deadline AS "previousDeadline",e.new_deadline AS "newDeadline",e.reason,e.created_at AS "createdAt",u.full_name AS "actorName"
        FROM complaint_sla_events e JOIN complaints c ON c.id=e.complaint_id LEFT JOIN users u ON u.id=e.actor_id
        ORDER BY e.created_at DESC LIMIT 100`),
    ]);
    return {metrics:counts[0],deadlines,events,policies:await this.policies()};
  }

  async updatePolicy(user:SessionUser,priority:PriorityLevel,dto:UpdateSlaPolicyDto){
    if(dto.warningBeforeHours>=dto.targetHours)throw new BadRequestException('The warning window must be shorter than the target duration.');
    const reason=dto.reason.trim();
    if(reason.length<8)throw new BadRequestException('Document why the SLA policy is changing.');
    return this.db.transaction(async manager=>{
      const policy=unwrapQueryRows<{priorityLevel:PriorityLevel;targetHours:number;warningBeforeHours:number;updatedAt:Date}>(await manager.query('UPDATE sla_policies SET target_hours=$2,warning_before_hours=$3,updated_by=$4,updated_at=now() WHERE priority_level=$1 RETURNING priority_level AS "priorityLevel",target_hours AS "targetHours",warning_before_hours AS "warningBeforeHours",updated_at AS "updatedAt"',[priority,dto.targetHours,dto.warningBeforeHours,user.id]));
      if(!policy[0])throw new NotFoundException('SLA policy not found.');
      const active=await manager.query(`SELECT d.complaint_id AS id,d.started_at AS "startedAt",d.deadline_at AS "previousDeadline",d.extension_hours AS "extensionHours"
        FROM complaint_deadlines d JOIN complaints c ON c.id=d.complaint_id
        WHERE c.priority_level=$1 AND d.closed_at IS NULL AND c.status NOT IN ('resolved','rejected','duplicate_linked') FOR UPDATE OF d`,[priority]);
      for(const row of active){
        const next=new Date(new Date(row.startedAt).getTime()+(Number(dto.targetHours)+Number(row.extensionHours))*3_600_000);
        await manager.query('UPDATE complaint_deadlines SET deadline_at=$2,updated_at=now() WHERE complaint_id=$1',[row.id,next]);
        await manager.query(`INSERT INTO complaint_sla_events(complaint_id,event_type,deadline_snapshot,previous_deadline,new_deadline,actor_id,reason,metadata) VALUES($1,'policy_changed',$2,$3,$2,$4,$5,$6::jsonb)`,[row.id,next,row.previousDeadline,user.id,reason,JSON.stringify({priority,targetHours:dto.targetHours,warningBeforeHours:dto.warningBeforeHours})]);
      }
      await manager.query(`INSERT INTO audit_logs(actor_id,action,entity_type,metadata) VALUES($1,'sla.policy_updated','sla_policy',$2::jsonb)`,[user.id,JSON.stringify({priority,targetHours:dto.targetHours,warningBeforeHours:dto.warningBeforeHours,reason,affectedOpenDeadlines:active.length})]);
      return {...policy[0],affectedOpenDeadlines:active.length};
    });
  }

  async extendDeadline(user:SessionUser,id:string,dto:ExtendDeadlineDto){
    const reason=dto.reason.trim();
    if(reason.length<8)throw new BadRequestException('Document why this complaint needs more time.');
    return this.db.transaction(async manager=>{
      const rows=await manager.query(`SELECT c.reference,c.status,d.deadline_at AS "previousDeadline",d.closed_at AS "closedAt",d.extension_hours AS "extensionHours"
        FROM complaints c JOIN complaint_deadlines d ON d.complaint_id=c.id WHERE c.id=$1 FOR UPDATE OF d`,[id]);
      const row=rows[0];
      if(!row)throw new NotFoundException('Complaint deadline not found.');
      if(row.closedAt||['resolved','rejected','duplicate_linked'].includes(row.status))throw new BadRequestException('A closed complaint deadline cannot be extended.');
      const next=new Date(new Date(row.previousDeadline).getTime()+dto.hours*3_600_000);
      await manager.query('UPDATE complaint_deadlines SET deadline_at=$2,extension_hours=extension_hours+$3,extension_count=extension_count+1,extended_by=$4,last_extension_reason=$5,updated_at=now() WHERE complaint_id=$1',[id,next,dto.hours,user.id,reason]);
      await manager.query(`INSERT INTO complaint_sla_events(complaint_id,event_type,deadline_snapshot,previous_deadline,new_deadline,actor_id,reason,metadata) VALUES($1,'extended',$2,$3,$2,$4,$5,$6::jsonb)`,[id,next,row.previousDeadline,user.id,reason,JSON.stringify({hours:dto.hours})]);
      await manager.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'sla.deadline_extended','complaint',$2,$3::jsonb)`,[user.id,id,JSON.stringify({previousDeadline:row.previousDeadline,newDeadline:next,hours:dto.hours,reason})]);
      await manager.query(`INSERT INTO notifications(user_id,complaint_id,kind,title,message) SELECT DISTINCT recipient.id,$1,'sla_deadline_extended','Response deadline updated',$2
        FROM (SELECT reporter_id AS id FROM complaints WHERE id=$1 UNION SELECT worker_id AS id FROM assignments WHERE complaint_id=$1 AND status='active') recipient
        JOIN users u ON u.id=recipient.id LEFT JOIN notification_preferences p ON p.user_id=u.id
        WHERE u.status='active' AND COALESCE(p.in_app,true)=true`,[id,`The response target for report ${row.reference} was updated. The new deadline is ${next.toISOString()}.`]);
      return {complaintId:id,deadlineAt:next,extensionHours:Number(row.extensionHours)+dto.hours,reason};
    });
  }

  async processEscalations(){
    try{
      await this.db.transaction(async manager=>{
        const lock=await manager.query("SELECT pg_try_advisory_xact_lock(hashtext('civicsignal-sla-escalation')) AS locked");
        if(!lock[0]?.locked)return;
        const due=await manager.query(`SELECT c.id,c.reference,c.priority_level AS "priorityLevel",d.deadline_at AS "deadlineAt",p.warning_before_hours AS "warningBeforeHours"
          FROM complaints c JOIN complaint_deadlines d ON d.complaint_id=c.id JOIN sla_policies p ON p.priority_level=c.priority_level
          WHERE d.closed_at IS NULL AND c.status NOT IN ('resolved','rejected','duplicate_linked')
            AND (d.deadline_at<=now() OR (p.warning_before_hours>0 AND d.deadline_at<=now()+make_interval(secs=>(p.warning_before_hours*3600)::double precision)))
          ORDER BY d.deadline_at ASC LIMIT 200 FOR UPDATE OF d SKIP LOCKED`);
        for(const item of due){
          const remaining=new Date(item.deadlineAt).getTime()-Date.now();
          let eventType:string;
          if(remaining>0)eventType='approaching';
          else if(remaining<=-72*3_600_000)eventType='overdue_72h';
          else if(remaining<=-24*3_600_000)eventType='overdue_24h';
          else eventType='overdue';
          const inserted=await manager.query(`INSERT INTO complaint_sla_events(complaint_id,event_type,deadline_snapshot,reason) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,[item.id,eventType,item.deadlineAt,'Automated SLA deadline monitor.']);
          if(!inserted.length)continue;
          const title=eventType==='approaching'?'Response deadline approaching':'Response deadline escalation';
          const message=eventType==='approaching'?`Report ${item.reference} is approaching its configured ${item.priorityLevel} response target.`:`Report ${item.reference} is past its configured response target (${eventType.replaceAll('_',' ')}). Review and coordinate next steps.`;
          await manager.query(`INSERT INTO notifications(user_id,complaint_id,kind,title,message)
            SELECT DISTINCT recipients.id,$1,$2,$3,$4 FROM (
              SELECT id FROM users WHERE role='administrator' AND status='active'
              UNION SELECT worker_id FROM assignments WHERE complaint_id=$1 AND status='active'
            ) recipients JOIN users u ON u.id=recipients.id LEFT JOIN notification_preferences p ON p.user_id=u.id
            WHERE u.status='active' AND COALESCE(p.in_app,true)=true`,[item.id,`sla_${eventType}`,title,message]);
        }
      });
    }catch(error){this.logger.error(`SLA escalation scan failed: ${error instanceof Error?error.message:'unknown error'}`);}
  }
}
