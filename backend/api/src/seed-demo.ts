import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { resolve } from 'node:path';
import * as argon2 from 'argon2';
import type { EntityManager } from 'typeorm';
import { calculatePriority } from './domain';

dotenv.config({ path: resolve(process.cwd(),'../../.env') });
const password=process.env.DEMO_SEED_PASSWORD??'';
const isStrongPassword=/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/.test(password);
const urls=['demo.citizen1@civicsignal.local','demo.citizen2@civicsignal.local','demo.worker.roads@civicsignal.local','demo.worker.sanitation@civicsignal.local'];

async function createUser(manager:EntityManager,email:string,name:string,role:'citizen'|'field_worker',passwordHash:string,departmentId:string|null,specializations:string[]=[]):Promise<string>{
  const rows=await manager.query('INSERT INTO users(email,password_hash,full_name,role,department_id,email_notifications) VALUES($1,$2,$3,$4,$5,false) RETURNING id',[email,passwordHash,name,role,departmentId]);
  const id=String(rows[0].id);
  await manager.query('INSERT INTO notification_preferences(user_id,in_app,email) VALUES($1,true,false)',[id]);
  if(role==='field_worker')await manager.query('INSERT INTO worker_profiles(user_id,specializations,service_area) VALUES($1,$2,$3)',[id,specializations,'Demonstration district']);
  else await manager.query("INSERT INTO consent_records(user_id,consent_type,policy_version,granted) VALUES($1,'terms','demo-seed',true)",[id]);
  return id;
}

async function seed():Promise<void>{
  if(process.env.NODE_ENV!=='development'||process.env.DEMO_SEED_ENABLED!=='true')throw new Error('Demo data can only be added when NODE_ENV=development and DEMO_SEED_ENABLED=true.');
  if(!isStrongPassword)throw new Error('Enter a 12+ character password with upper and lower case letters, a number and a symbol.');
  const databaseUrl=process.env.DATABASE_URL;
  if(!databaseUrl)throw new Error('DATABASE_URL is required.');
  const parsedUrl=new URL(databaseUrl);
  if(parsedUrl.hostname==='postgres')parsedUrl.hostname='127.0.0.1';
  if(!['localhost','127.0.0.1','::1'].includes(parsedUrl.hostname))throw new Error('The demo seeder only connects to a local database host.');
  process.env.DATABASE_URL=parsedUrl.toString();
  const {AppDataSource}=await import('./data-source');
  await AppDataSource.initialize();
  try{
    await AppDataSource.runMigrations();
    const administrators=await AppDataSource.query("SELECT id FROM users WHERE role='administrator' AND status='active' ORDER BY created_at LIMIT 1");
    if(!administrators.length)throw new Error('Provision a local administrator before adding demonstration records.');
    const existing=await AppDataSource.query('SELECT email FROM users WHERE email=ANY($1::text[])',[urls]);
    if(existing.length)throw new Error('One or more demonstration accounts already exist. No records were changed.');
    const collisions=await AppDataSource.query("SELECT reference FROM complaints WHERE reference LIKE 'DEMO-CS-%' LIMIT 1");
    if(collisions.length)throw new Error('Demonstration complaint references already exist. No records were changed.');
    const passwordHash=await argon2.hash(password,{type:argon2.argon2id});
    const adminId=String(administrators[0].id);
    await AppDataSource.transaction(async(manager)=>{
      const departments=await manager.query(`INSERT INTO departments(name,description) VALUES('Demonstration Roads','Sample municipal road maintenance team.'),('Demonstration Sanitation','Sample municipal sanitation team.') ON CONFLICT(name) DO UPDATE SET description=EXCLUDED.description RETURNING id,name`);
      const roadsId=String(departments.find((item:{name:string;id:string})=>item.name==='Demonstration Roads')?.id);
      const sanitationId=String(departments.find((item:{name:string;id:string})=>item.name==='Demonstration Sanitation')?.id);
      if(!roadsId||!sanitationId)throw new Error('Could not create the demonstration departments.');
      await manager.query("UPDATE issue_categories SET department_id=$1 WHERE key='road_damage'",[roadsId]);
      await manager.query("UPDATE issue_categories SET department_id=$1 WHERE key IN ('garbage_accumulation','sewage_problem')",[sanitationId]);
      const citizenOne=await createUser(manager,urls[0],'Demo Citizen One','citizen',passwordHash,null);
      const citizenTwo=await createUser(manager,urls[1],'Demo Citizen Two','citizen',passwordHash,null);
      const roadsWorker=await createUser(manager,urls[2],'Demo Roads Worker','field_worker',passwordHash,roadsId,['road_damage']);
      await createUser(manager,urls[3],'Demo Sanitation Worker','field_worker',passwordHash,sanitationId,['garbage_accumulation','sewage_problem']);
      const createdAt=new Date();
      const roadPriority=calculatePriority({severity:4,safetyImpact:4,infrastructureImpact:3,verifiedReports:0,ageHours:0,category:'road_damage'});
      const road=await manager.query(`INSERT INTO complaints(reference,reporter_id,title,description,landmark,category,category_confirmed,status,location,priority_score,priority_level,priority_breakdown,severity,safety_impact,infrastructure_impact,ai_status,ai_explanation,created_at)
        VALUES('DEMO-CS-001',$1,'[DEMO] Road surface damage near Sample Junction','Demonstration record only. No AI analysis was run for this pre-seeded complaint. Submit a fresh report to exercise live classification.','Sample Junction','road_damage',true,'assigned',ST_SetSRID(ST_MakePoint(77.5946,12.9716),4326)::geography,$2,$3,$4::jsonb,4,4,3,'manual_review','Seed record; submit a fresh issue to see live AI results.', $5) RETURNING id`,[citizenOne,roadPriority.score,roadPriority.level,JSON.stringify(roadPriority.breakdown),createdAt]);
      const roadId=String(road[0].id);
      const wastePriority=calculatePriority({severity:2,safetyImpact:2,infrastructureImpact:2,verifiedReports:0,ageHours:0,category:'garbage_accumulation'});
      const waste=await manager.query(`INSERT INTO complaints(reference,reporter_id,title,description,landmark,category,category_confirmed,status,location,priority_score,priority_level,priority_breakdown,severity,safety_impact,infrastructure_impact,ai_status,ai_explanation)
        VALUES('DEMO-CS-002',$1,'[DEMO] Uncollected waste near the public bus stop','Demonstration record only. No AI analysis was run for this pre-seeded complaint. Submit a fresh report to exercise live classification.','Sample Bus Stop','garbage_accumulation',true,'under_review',ST_SetSRID(ST_MakePoint(77.5972,12.9734),4326)::geography,$2,$3,$4::jsonb,2,2,2,'manual_review','Seed record; submit a fresh issue to see live AI results.') RETURNING id`,[citizenTwo,wastePriority.score,wastePriority.level,JSON.stringify(wastePriority.breakdown)]);
      const wasteId=String(waste[0].id);
      const now=new Date().toISOString();
      await manager.query('INSERT INTO complaint_status_history(complaint_id,new_status,actor_id,note,created_at) VALUES($1,$2,$3,$4,$5)',[roadId,'submitted',citizenOne,'Demonstration report created by the local demo seed.',now]);
      for(const [status,note] of [['under_review','Demonstration report reviewed by staff.'],['verified','Demonstration report verified for dispatch.'],['assigned','Demonstration task assigned to the roads team.']] as const){
        await manager.query('INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,$2,$3,$4,$5)',[roadId,status==='under_review'?'submitted':status==='verified'?'under_review':'verified',status,adminId,note]);
      }
      await manager.query('INSERT INTO assignments(complaint_id,worker_id,assigned_by) VALUES($1,$2,$3)',[roadId,roadsWorker,adminId]);
      await manager.query('INSERT INTO complaint_status_history(complaint_id,new_status,actor_id,note) VALUES($1,$2,$3,$4)',[wasteId,'submitted',citizenTwo,'Demonstration report created by the local demo seed.']);
      await manager.query('INSERT INTO complaint_status_history(complaint_id,previous_status,new_status,actor_id,note) VALUES($1,$2,$3,$4,$5)',[wasteId,'submitted','under_review',adminId,'Demonstration report queued for review.']);
      await manager.query("INSERT INTO priority_history(complaint_id,old_score,new_score,breakdown,changed_by,reason) VALUES($1,0,$2,$3::jsonb,$4,'Initial transparent priority calculation for local demo data.'),($5,0,$6,$7::jsonb,$4,'Initial transparent priority calculation for local demo data.')",[roadId,roadPriority.score,JSON.stringify(roadPriority.breakdown),adminId,wasteId,wastePriority.score,JSON.stringify(wastePriority.breakdown)]);
      await manager.query("INSERT INTO notifications(user_id,complaint_id,kind,title,message) VALUES($1,$2,'task_assigned','[DEMO] Task assigned',$3),($4,$5,'complaint_submitted','[DEMO] Report received',$6)",[roadsWorker,roadId,'Demonstration report DEMO-CS-001 is assigned to you.',citizenTwo,wasteId,'Demonstration report DEMO-CS-002 is awaiting municipal review.']);
      await manager.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'demo.seeded','complaint',$2,$3::jsonb),($1,'demo.seeded','complaint',$4,$3::jsonb)",[adminId,roadId,JSON.stringify({label:'DEMONSTRATION DATA',seedVersion:1}),wasteId]);
    });
    process.stdout.write('Local demonstration data created. Demo citizen and worker accounts use the password entered for this run. Demo report references are DEMO-CS-001 and DEMO-CS-002.\n');
  }finally{await AppDataSource.destroy();}
}

seed().catch((error:unknown)=>{console.error(error instanceof Error?error.message:'Demonstration data could not be created.');process.exitCode=1;});
