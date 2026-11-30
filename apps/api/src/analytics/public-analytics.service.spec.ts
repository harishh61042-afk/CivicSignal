import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PublicAnalyticsService } from './public-analytics.service';

describe('PublicAnalyticsService',()=>{
  it('suppresses summary metrics below five reports and returns only aggregates',async()=>{
    const query=jest.fn()
      .mockResolvedValueOnce([{total:4,resolved:1,pending:3,averageResolutionHours:2}])
      .mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const service=new PublicAnalyticsService({query} as unknown as DataSource);
    const result=await service.overview('2026-01-01','2026-01-31');
    expect(result.metrics).toBeNull();
    expect(result.insufficientData).toBe(true);
    expect(result.minimumGroupSize).toBe(5);
    expect(result.notice.toLowerCase()).toContain('academic project');
    expect(JSON.stringify(result)).not.toMatch(/reporter|email|description|phone|worker|photo/i);
    expect(query).toHaveBeenCalledTimes(5);
    expect(query.mock.calls[1][1]).toEqual(['2026-01-01','2026-02-01',5]);
  });

  it('rejects impossible calendar dates before querying the database',async()=>{
    const query=jest.fn();const service=new PublicAnalyticsService({query} as unknown as DataSource);
    await expect(service.overview('2026-02-30','2026-03-01')).rejects.toBeInstanceOf(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });
});
