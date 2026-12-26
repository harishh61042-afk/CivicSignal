import { DataSource } from 'typeorm';
import { SessionUser } from '../common';
import { SlaService } from './sla.service';

const administrator:SessionUser={id:'admin-1',email:'admin@example.test',fullName:'Admin',role:'administrator'};

function makeDatabase(query:jest.Mock){
  return {
    transaction:jest.fn(async(work:(manager:{query:jest.Mock})=>Promise<unknown>)=>work({query})),
  } as unknown as DataSource;
}

describe('SlaService escalation worker',()=>{
  it('uses the database advisory lock and creates one overdue notification event',async()=>{
    const dueAt=new Date(Date.now()-2*60*60*1000);
    const query=jest.fn()
      .mockResolvedValueOnce([{locked:true}])
      .mockResolvedValueOnce([{id:'complaint-1',reference:'CS-TEST-1',priorityLevel:'high',deadlineAt:dueAt,warningBeforeHours:1}])
      .mockResolvedValueOnce([{id:'event-1'}])
      .mockResolvedValueOnce([]);
    const service=new SlaService(makeDatabase(query));

    await service.processEscalations();

    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[2][1][1]).toBe('overdue');
    expect(query.mock.calls[3][0]).toContain('INSERT INTO notifications');
  });

  it('does not notify again when the unique escalation event already exists',async()=>{
    const query=jest.fn()
      .mockResolvedValueOnce([{locked:true}])
      .mockResolvedValueOnce([{id:'complaint-1',reference:'CS-TEST-1',priorityLevel:'high',deadlineAt:new Date(Date.now()-60_000),warningBeforeHours:1}])
      .mockResolvedValueOnce([]);
    const service=new SlaService(makeDatabase(query));

    await service.processEscalations();

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[2][0]).toContain('ON CONFLICT DO NOTHING');
  });

  it('skips a scan if another API instance owns the advisory lock',async()=>{
    const query=jest.fn().mockResolvedValueOnce([{locked:false}]);
    const service=new SlaService(makeDatabase(query));

    await service.processEscalations();

    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('SlaService policy update',()=>{
  it('unwraps the PostgreSQL RETURNING tuple and recalculates open deadlines transactionally',async()=>{
    const startedAt=new Date('2026-11-20T12:00:00.000Z');
    const query=jest.fn()
      .mockResolvedValueOnce([[{priorityLevel:'high',targetHours:48,warningBeforeHours:12,updatedAt:new Date()}],1])
      .mockResolvedValueOnce([{id:'complaint-1',startedAt,previousDeadline:new Date('2026-11-21T12:00:00.000Z'),extensionHours:2}])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const service=new SlaService(makeDatabase(query));

    const result=await service.updatePolicy(administrator,'high',{targetHours:48,warningBeforeHours:12,reason:'Adjusted for field workload'});

    expect(result.affectedOpenDeadlines).toBe(1);
    expect(query.mock.calls[0][0]).toContain('RETURNING');
    expect(query.mock.calls[2][1][1]).toEqual(new Date(startedAt.getTime()+50*60*60*1000));
    expect(query.mock.calls[3][0]).toContain("'policy_changed'");
  });
});
