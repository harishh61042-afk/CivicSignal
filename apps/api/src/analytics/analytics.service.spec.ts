import { AnalyticsService } from './analytics.service';
import { DataSource } from 'typeorm';

describe('AnalyticsService',()=>{
  let query: jest.Mock;
  let service: AnalyticsService;
  beforeEach(()=>{query=jest.fn();service=new AnalyticsService({query} as unknown as DataSource);});

  it('orders assigned work using nearest-neighbor Haversine distances from the supplied start',async()=>{
    query.mockResolvedValueOnce([{id:'worker-1',fullName:'Worker One'}]).mockResolvedValueOnce([
      {id:'far',reference:'CS-FAR',title:'Far',status:'assigned',priorityLevel:'critical',category:'road_damage',latitude:0,longitude:1,accepted:false},
      {id:'near',reference:'CS-NEAR',title:'Near',status:'in_progress',priorityLevel:'low',category:'road_damage',latitude:0,longitude:0.1,accepted:true},
      {id:'next',reference:'CS-NEXT',title:'Next',status:'assigned',priorityLevel:'high',category:'road_damage',latitude:0,longitude:0.2,accepted:false},
    ]);
    const result=await service.routePlan({workerId:'worker-1',latitude:0,longitude:0});
    expect(result.sequence.map((row)=>row.id)).toEqual(['near','next','far']);
    expect(result.sequence.map((row)=>row.stop)).toEqual([1,2,3]);
    expect(result.totalStraightLineMeters).toBeGreaterThan(110_000);
    expect(result.limitation).toMatch(/not a road route/i);
  });

  it('returns a measured chronological baseline comparison for a complete seasonal history',async()=>{
    const monthly=Array.from({length:48},(_,index)=>({category:'road_damage',label:'Road damage',month:`${2022+Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}-01`,reports:1}));
    query.mockResolvedValueOnce(monthly).mockResolvedValueOnce([]);
    const result=await service.predictiveMaintenance();
    expect(result.sufficientHistory).toBe(true);
    expect(result.categories[0].forecast).toHaveLength(3);
    expect(result.categories[0].forecast?.[0].expectedReports).toBe(1);
    expect(result.categories[0].evaluation).toEqual({holdoutMonths:6,seasonalNaiveMae:0,lastMonthBaselineMae:0});
  });

  it('does not forecast when report history is too sparse',async()=>{
    const monthly=Array.from({length:48},(_,index)=>({category:'road_damage',label:'Road damage',month:`${2022+Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}-01`,reports:0}));
    query.mockResolvedValueOnce(monthly).mockResolvedValueOnce([]);
    const result=await service.predictiveMaintenance();
    expect(result.insufficientData).toBe(true);
    expect(result.categories[0].forecast).toBeNull();
    expect(result.categories[0].evaluation).toBeNull();
  });
});
