import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { MailService } from '../mail/mail.service';
import { ProgressDto } from './complaints.dto';
import { ComplaintsService } from './complaints.service';
import { PriorityService } from './priority.service';

describe('field assignment acceptance', () => {
  const worker = { id: 'worker-1', email: 'worker@example.test', fullName: 'Field Worker', role: 'field_worker' as const };
  const makeService = (query: jest.Mock) => new ComplaintsService(
    { query } as unknown as DataSource,
    {} as ConfigService,
    {} as PriorityService,
    {} as MailService,
  );

  it('records acceptance for an active assignment', async () => {
    const acceptedAt = new Date('2026-11-29T09:00:00.000Z');
    const query = jest.fn().mockResolvedValueOnce([{ acceptedAt }]).mockResolvedValueOnce([]);
    const service = makeService(query);

    await expect(service.acceptAssignment(worker, 'complaint-1')).resolves.toEqual({ accepted: true, acceptedAt });
    expect(query.mock.calls[0][0]).toContain("status='active'");
    expect(query.mock.calls[0][1]).toEqual(['complaint-1', worker.id]);
    expect(query.mock.calls[1][1]).toContain('assignment.accepted');
  });

  it('does not let an unassigned worker accept a task', async () => {
    const service = makeService(jest.fn().mockResolvedValue([]));
    await expect(service.acceptAssignment(worker, 'complaint-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires the assignment to be accepted before progress is recorded', async () => {
    const query = jest.fn().mockResolvedValue([{
      status: 'assigned', reference: 'CS-TEST-001', reporterId: 'citizen-1', assigned: true, acceptedAt: null,
    }]);
    const service = makeService(query);
    const progress = Object.assign(new ProgressDto(), { status: 'in_progress', note: 'Work started at the site.' });

    await expect(service.updateProgress(worker, 'complaint-1', progress, [])).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('reserves after-repair evidence for verification submissions', async () => {
    const query = jest.fn().mockResolvedValue([{
      status: 'in_progress', reference: 'CS-TEST-001', reporterId: 'citizen-1', assigned: true, acceptedAt: new Date(),
    }]);
    const service = makeService(query);
    const progress = Object.assign(new ProgressDto(), { status: 'in_progress', note: 'Work is underway at the site.', evidenceRole: 'after' });

    await expect(service.updateProgress(worker, 'complaint-1', progress, [])).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('complaint event stream authorization', () => {
  const citizen={id:'citizen-2',email:'citizen@example.test',fullName:'Following Citizen',role:'citizen' as const};
  const makeService=(query:jest.Mock)=>new ComplaintsService({query} as unknown as DataSource,{} as ConfigService,{} as PriorityService,{} as MailService);

  it('allows a citizen who follows the complaint to receive its sanitized event snapshot',async()=>{
    const query=jest.fn().mockResolvedValue([{status:'in_progress',updatedAt:new Date('2026-11-29T09:00:00Z'),reporterId:'citizen-1',assigned:false,follower:true,activityAt:new Date('2026-11-29T09:00:00Z')}]);
    await expect(makeService(query).eventSnapshot(citizen,'complaint-1')).resolves.toMatchObject({status:'in_progress'});
    expect(query.mock.calls[0][0]).toContain('complaint_followers');
  });

  it('denies a citizen who neither owns nor follows the complaint',async()=>{
    const query=jest.fn().mockResolvedValue([{status:'in_progress',updatedAt:new Date(),reporterId:'citizen-1',assigned:false,follower:false,activityAt:new Date()}]);
    await expect(makeService(query).eventSnapshot(citizen,'complaint-1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
