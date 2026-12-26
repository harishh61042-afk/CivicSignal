import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import sharp from 'sharp';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SessionUser } from '../common';

type StoredImage = { storageKey: string; buffer: Buffer; sha256: string };

@Injectable()
export class ComplaintMessagesService {
  constructor(private readonly db: DataSource,private readonly config: ConfigService) {}

  async list(user: SessionUser,complaintId: string) {
    await this.assertAccess(user,complaintId);
    await this.markRead(user,complaintId);
    return this.db.query(`SELECT m.id,m.sender_id AS "senderId",u.full_name AS "senderName",u.role AS "senderRole",m.body,m.created_at AS "createdAt",
      COALESCE((SELECT json_agg(json_build_object('id',i.id,'url',concat('/api/v1/complaints/',m.complaint_id,'/images/',i.id),'createdAt',i.created_at) ORDER BY i.created_at)
        FROM complaint_message_attachments a JOIN complaint_images i ON i.id=a.image_id WHERE a.message_id=m.id),'[]'::json) AS attachments,
      EXISTS(SELECT 1 FROM complaint_message_reads r WHERE r.message_id=m.id AND r.user_id=$2) AS "readByMe"
      FROM complaint_messages m JOIN users u ON u.id=m.sender_id WHERE m.complaint_id=$1 ORDER BY m.created_at ASC LIMIT 200`,[complaintId,user.id]);
  }

  async send(user: SessionUser,complaintId: string,bodyValue: string|undefined,files: Express.Multer.File[]) {
    await this.assertAccess(user,complaintId);
    const body=bodyValue?.trim()??'';
    if(body.length>4000)throw new BadRequestException('Messages must be 4,000 characters or fewer.');
    if(!body&&!files.length)throw new BadRequestException('Write a message or attach at least one image.');
    if(files.length>3)throw new BadRequestException('Attach no more than three images to one message.');
    const images=await Promise.all(files.map(file=>this.processImage(file)));
    const directory=this.uploadDir();
    await mkdir(directory,{recursive:true});
    try {
      for(const image of images)await writeFile(join(directory,image.storageKey),image.buffer,{flag:'wx',mode:0o600});
      const result=await this.db.transaction(async(manager)=>{
        const inserted=await manager.query('INSERT INTO complaint_messages(complaint_id,sender_id,body) VALUES($1,$2,$3) RETURNING id,created_at AS "createdAt"',[complaintId,user.id,body]);
        for(const image of images){
          const metadata=await manager.query(`INSERT INTO complaint_images(complaint_id,uploader_id,storage_key,media_role,content_type,byte_size,sha256,sha256_checked_at)
            VALUES($1,$2,$3,'message','image/jpeg',$4,$5,now()) RETURNING id,created_at AS "createdAt"`,[complaintId,user.id,image.storageKey,image.buffer.length,image.sha256]);
          await manager.query('INSERT INTO complaint_message_attachments(message_id,image_id) VALUES($1,$2)',[inserted[0].id,metadata[0].id]);
        }
        const recipients=await manager.query(`SELECT DISTINCT u.id FROM complaints c JOIN users u ON u.status='active'
          LEFT JOIN assignments a ON a.complaint_id=c.id AND a.status='active'
          WHERE c.id=$1 AND u.id<>$2 AND (u.role='administrator' OR u.id=c.reporter_id OR u.id=a.worker_id)`,[complaintId,user.id]);
        const notice=`${user.role==='citizen'?'The resident':'The municipal team'} sent an update about report ${complaintId.slice(0,8)}.`;
        for(const recipient of recipients)await manager.query(`INSERT INTO notifications(user_id,complaint_id,kind,title,message)
          SELECT $1,$2,'complaint_message','New report message',$3 WHERE COALESCE((SELECT in_app FROM notification_preferences WHERE user_id=$1),true)`,[recipient.id,complaintId,notice]);
        await manager.query(`UPDATE complaints SET updated_at=now() WHERE id=$1`,[complaintId]);
        return {id:inserted[0].id,createdAt:inserted[0].createdAt};
      });
      return {...result,attachmentCount:images.length};
    }catch(error){
      await Promise.all(images.map(image=>unlink(join(directory,image.storageKey)).catch(()=>undefined)));
      throw error;
    }
  }

  async unreadCount(user: SessionUser) {
    const rows=await this.db.query(`SELECT count(*)::int AS count FROM complaint_messages m
      JOIN complaints c ON c.id=m.complaint_id
      WHERE m.sender_id<>$1 AND NOT EXISTS(SELECT 1 FROM complaint_message_reads r WHERE r.message_id=m.id AND r.user_id=$1)
        AND (c.reporter_id=$1 OR EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$1 AND a.status IN ('active','completed')) OR $2='administrator')`,[user.id,user.role]);
    return {unreadCount:Number(rows[0]?.count??0)};
  }

  private async markRead(user: SessionUser,complaintId: string) {
    await this.db.query(`INSERT INTO complaint_message_reads(message_id,user_id)
      SELECT id,$2 FROM complaint_messages WHERE complaint_id=$1 AND sender_id<>$2 ON CONFLICT DO NOTHING`,[complaintId,user.id]);
  }

  async assertAccess(user: SessionUser,complaintId: string) {
    const rows=await this.db.query(`SELECT c.reporter_id AS "reporterId",
      EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$2 AND a.status IN ('active','completed')) AS assigned
      FROM complaints c WHERE c.id=$1`,[complaintId,user.id]);
    if(!rows[0])throw new NotFoundException('Complaint not found.');
    if(user.role==='administrator')return;
    if(user.role==='citizen'&&rows[0].reporterId!==user.id)throw new ForbiddenException('Only the report owner and municipal participants can use this conversation.');
    if(user.role==='field_worker'&&!rows[0].assigned)throw new ForbiddenException('This report is not assigned to you.');
  }

  private async processImage(file: Express.Multer.File): Promise<StoredImage> {
    if(!file?.buffer||file.size>5*1024*1024)throw new BadRequestException('Each message image must be 5 MB or smaller.');
    try{
      const input=sharp(file.buffer,{limitInputPixels:24_000_000,failOn:'error'});
      const meta=await input.metadata();
      if(!meta.width||!meta.height||!['jpeg','png','webp'].includes(meta.format??''))throw new BadRequestException('Attach a valid JPEG, PNG or WebP image.');
      const buffer=await input.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).jpeg({quality:82,mozjpeg:true}).toBuffer();
      return {storageKey:`${randomUUID()}.jpg`,buffer,sha256:createHash('sha256').update(buffer).digest('hex')};
    }catch(error){
      if(error instanceof BadRequestException)throw error;
      throw new BadRequestException('The attached image could not be decoded.');
    }
  }

  private uploadDir(): string { return this.config.get<string>('UPLOAD_DIR',join(process.cwd(),'uploads')); }
}
