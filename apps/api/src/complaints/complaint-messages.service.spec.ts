import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { ComplaintMessagesService } from './complaint-messages.service';

describe('ComplaintMessagesService access control',()=>{
  let query:jest.Mock;
  let service:ComplaintMessagesService;
  beforeEach(()=>{query=jest.fn();service=new ComplaintMessagesService({query} as unknown as DataSource,{get:jest.fn()} as unknown as ConfigService);});

  it('denies citizens who do not own the report even if they know its UUID',async()=>{
    query.mockResolvedValueOnce([{reporterId:'owner-id',assigned:false}]);
    await expect(service.assertAccess({id:'different-user',email:'',fullName:'',role:'citizen'},'complaint-id')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies workers who are not assigned to the report',async()=>{
    query.mockResolvedValueOnce([{reporterId:'owner-id',assigned:false}]);
    await expect(service.assertAccess({id:'worker-id',email:'',fullName:'',role:'field_worker'},'complaint-id')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows the complaint owner and an assigned worker',async()=>{
    query.mockResolvedValueOnce([{reporterId:'owner-id',assigned:false}]);
    await expect(service.assertAccess({id:'owner-id',email:'',fullName:'',role:'citizen'},'complaint-id')).resolves.toBeUndefined();
    query.mockResolvedValueOnce([{reporterId:'owner-id',assigned:true}]);
    await expect(service.assertAccess({id:'worker-id',email:'',fullName:'',role:'field_worker'},'complaint-id')).resolves.toBeUndefined();
  });

  it('does not disclose whether an unavailable complaint exists',async()=>{
    query.mockResolvedValueOnce([]);
    await expect(service.assertAccess({id:'owner-id',email:'',fullName:'',role:'citizen'},'missing-id')).rejects.toBeInstanceOf(NotFoundException);
  });
});
