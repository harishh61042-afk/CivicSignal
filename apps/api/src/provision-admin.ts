import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import * as argon2 from 'argon2';
import type { DataSource } from 'typeorm';

dotenv.config({ path: resolve(process.cwd(),'../../.env') });
let appDataSource: DataSource | undefined;

function hiddenPrompt(label: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    const line = createInterface({ input: stdin, output: stdout });
    return line.question(label).finally(() => line.close());
  }
  return new Promise((resolvePrompt) => {
    stdout.write(label);
    let value='';
    stdin.setRawMode(true);stdin.resume();
    const onData=(chunk:Buffer)=>{
      const key=chunk.toString('utf8');
      if(key==="\u0003"){stdin.setRawMode(false);stdout.write('\n');process.exit(130);}
      if(key==='\r'||key==='\n'){stdin.off('data',onData);stdin.setRawMode(false);stdin.pause();stdout.write('\n');resolvePrompt(value);return;}
      if(key==='\u007f'||key==='\b'){if(value.length){value=value.slice(0,-1);stdout.write('\b \b');}return;}
      if(key.length===1&&key>=' '){value+=key;stdout.write('*');}
    };
    stdin.on('data',onData);
  });
}

async function main(): Promise<void> {
  const { AppDataSource } = await import('./data-source');
  appDataSource = AppDataSource;
  const line=createInterface({input:stdin,output:stdout});
  const email=(await line.question(`Administrator email${process.env.ADMIN_EMAIL?` (${process.env.ADMIN_EMAIL})`:''}: `)).trim().toLowerCase()||process.env.ADMIN_EMAIL||'';
  const fullName=(await line.question('Administrator full name: ')).trim();
  line.close();
  const password=await hiddenPrompt('Administrator password (12+ characters): ');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Enter a valid email address.');
  if(fullName.length<2)throw new Error('Enter a name with at least two characters.');
  if(!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/.test(password))throw new Error('Use 12 or more characters with upper and lower case letters, a number and a symbol.');
  await AppDataSource.initialize();
  await AppDataSource.runMigrations();
  const existing=await AppDataSource.query('SELECT id,role FROM users WHERE email=$1',[email]);
  if(existing.length)throw new Error(`An account already uses ${email}. The command will not change its role.`);
  const passwordHash=await argon2.hash(password,{type:argon2.argon2id});
  const rows=await AppDataSource.query(`INSERT INTO users(email,password_hash,full_name,role) VALUES($1,$2,$3,'administrator') RETURNING id`,[email,passwordHash,fullName]);
  await AppDataSource.query('INSERT INTO notification_preferences(user_id) VALUES($1)',[rows[0].id]);
  await AppDataSource.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES($1,'admin.provisioned','user',$1)`,[rows[0].id]);
  stdout.write(`Administrator account provisioned for ${email}. Sign in at http://localhost:5173/login.\n`);
}

main().catch((error:unknown)=>{console.error(error instanceof Error?error.message:'Administrator provisioning failed.');process.exitCode=1;}).finally(async()=>{if(appDataSource?.isInitialized)await appDataSource.destroy();});
