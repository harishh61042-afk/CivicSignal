import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AnalyticsFilterDto, HotspotFilterDto, RoutePlanDto } from './analytics.dto';

@Injectable()
export class AnalyticsService {
  constructor(private readonly db: DataSource) {}

  private filter(filters: AnalyticsFilterDto) {
    const conditions = ['c.created_at >= COALESCE($1::date::timestamptz, now()-interval \'90 days\')','c.created_at < COALESCE($2::date::timestamptz + interval \'1 day\', now()+interval \'1 day\')'];
    const params: unknown[] = [filters.from ?? null, filters.to ?? null];
    if (filters.departmentId) { params.push(filters.departmentId); conditions.push(`ic.department_id=$${params.length}`); }
    if (filters.category) { params.push(filters.category); conditions.push(`c.category=$${params.length}`); }
    if (filters.priority) { params.push(filters.priority); conditions.push(`c.priority_level=$${params.length}`); }
    if (filters.status) { params.push(filters.status); conditions.push(`c.status=$${params.length}`); }
    if (filters.search?.trim()) { params.push(`%${filters.search.trim().replace(/[\\%_]/g,'\\$&')}%`); conditions.push(`(c.reference ILIKE $${params.length} OR c.title ILIKE $${params.length})`); }
    return { sql: conditions.join(' AND '), params };
  }

  async overview(filters: AnalyticsFilterDto) {
    const filter = this.filter(filters);
    const [totals, categories, trends, workloads, recent, map] = await Promise.all([
      this.db.query(`SELECT count(*)::int AS total,count(*) FILTER(WHERE c.status IN ('submitted','under_review','verified'))::int AS pending,count(*) FILTER(WHERE c.status IN ('assigned','in_progress','pending_verification'))::int AS "inProgress",count(*) FILTER(WHERE c.status='resolved')::int AS resolved,count(*) FILTER(WHERE c.priority_level='critical' AND c.status NOT IN ('resolved','rejected','duplicate_linked'))::int AS critical,count(*) FILTER(WHERE c.status='duplicate_linked')::int AS duplicates,count(*) FILTER(WHERE c.status NOT IN ('resolved','rejected','duplicate_linked'))::int AS unresolved,ROUND(AVG(EXTRACT(EPOCH FROM (c.resolved_at-c.created_at))/3600) FILTER(WHERE c.resolved_at IS NOT NULL)::numeric,1) AS "averageResolutionHours" FROM complaints c JOIN issue_categories ic ON ic.key=c.category WHERE ${filter.sql}`,filter.params),
      this.db.query(`SELECT c.category,ic.label,count(*)::int AS total,count(*) FILTER(WHERE c.status='resolved')::int AS resolved FROM complaints c JOIN issue_categories ic ON ic.key=c.category WHERE ${filter.sql} GROUP BY c.category,ic.label ORDER BY total DESC`,filter.params),
      this.db.query(`SELECT date_trunc('week',c.created_at)::date AS week,count(*)::int AS submitted,count(*) FILTER(WHERE c.status='resolved')::int AS resolved FROM complaints c JOIN issue_categories ic ON ic.key=c.category WHERE ${filter.sql} GROUP BY 1 ORDER BY 1`,filter.params),
      this.db.query(`SELECT u.id,u.full_name AS "fullName",u.department_id AS "departmentId",d.name AS department,count(a.id) FILTER(WHERE a.status='active')::int AS active,(SELECT count(*)::int FROM assignments ca WHERE ca.worker_id=u.id AND ca.status='completed') AS completed FROM users u JOIN departments d ON d.id=u.department_id LEFT JOIN assignments a ON a.worker_id=u.id WHERE u.role='field_worker' AND u.status='active' GROUP BY u.id,d.name ORDER BY active DESC,completed DESC LIMIT 100`),
      this.db.query(`SELECT l.id,l.action,l.entity_type AS "entityType",l.created_at AS "createdAt",u.full_name AS "actorName",c.reference FROM audit_logs l LEFT JOIN users u ON u.id=l.actor_id LEFT JOIN complaints c ON c.id=l.entity_id ORDER BY l.created_at DESC LIMIT 12`),
      this.db.query(`SELECT c.id,c.reference,c.title,c.category,c.status,c.priority_level AS "priorityLevel",ST_Y(c.location::geometry) AS latitude,ST_X(c.location::geometry) AS longitude FROM complaints c JOIN issue_categories ic ON ic.key=c.category WHERE ${filter.sql} AND c.status NOT IN ('resolved','rejected','duplicate_linked') ORDER BY c.priority_score DESC LIMIT 2000`,filter.params),
    ]);
    const total = Number(totals[0].total);
    const resolved = Number(totals[0].resolved);
    const pendingAging = await this.db.query(`SELECT count(*) FILTER(WHERE c.created_at<now()-interval '7 days')::int AS over_7_days,count(*) FILTER(WHERE c.created_at<now()-interval '30 days')::int AS over_30_days FROM complaints c JOIN issue_categories ic ON ic.key=c.category WHERE ${filter.sql} AND c.status NOT IN ('resolved','rejected','duplicate_linked')`,filter.params);
    return {
      metrics: { ...totals[0], resolutionRate: total ? Math.round((resolved/total)*1000)/10 : 0, pendingAging: pendingAging[0], activeWorkers: workloads.length },
      categories, trends, workloads, recentActivity: recent, mapPoints: map,
      definitions: { averageResolutionHours: 'Mean elapsed hours from submission to verified resolution for resolved complaints in the selected period.', resolutionRate: 'Resolved reports divided by all reports in the selected period.' },
    };
  }

  async csv(filters: AnalyticsFilterDto): Promise<string> {
    const filter = this.filter(filters);
    const rows = await this.db.query(`SELECT c.reference,c.title,c.category,c.status,c.priority_score AS priority_score,c.priority_level AS priority_level,ST_Y(c.location::geometry) AS latitude,ST_X(c.location::geometry) AS longitude,c.created_at AS created_at,c.resolved_at AS resolved_at FROM complaints c JOIN issue_categories ic ON ic.key=c.category WHERE ${filter.sql} ORDER BY c.created_at DESC LIMIT 10000`,filter.params);
    const headers = ['reference','title','category','status','priority_score','priority_level','latitude','longitude','created_at','resolved_at'];
    return [headers.join(','),...rows.map((row: Record<string, unknown>) => headers.map((header) => this.csvCell(row[header])).join(','))].join('\r\n');
  }

  async hotspots(filters: HotspotFilterDto) {
    const today = new Date();
    const to = filters.to ? new Date(`${filters.to.slice(0,10)}T00:00:00.000Z`) : new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()));
    const from = filters.from ? new Date(`${filters.from.slice(0,10)}T00:00:00.000Z`) : new Date(to.getTime()-365*24*60*60*1000);
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) throw new BadRequestException('The hotspot date range is invalid.');
    if ((to.getTime()-from.getTime())/86_400_000 > 5*366) throw new BadRequestException('Choose a hotspot date range of five years or less.');
    const start=from.toISOString().slice(0,10);
    const endExclusive=new Date(to.getTime()+86_400_000).toISOString().slice(0,10);
    const epsilon=Math.max(100,Math.min(5000,Number(filters.epsilonMeters)||500));
    const minimumReports=Math.max(2,Math.min(100,Number(filters.minimumReports)||3));
    const rows=await this.db.query(
      `WITH filtered AS (
         SELECT c.category,ic.label,c.status,c.priority_level,c.created_at,
           ST_Transform(c.location::geometry,3857) AS point
         FROM complaints c JOIN issue_categories ic ON ic.key=c.category
         WHERE c.created_at >= $1::date AND c.created_at < $2::date
           AND c.status NOT IN ('rejected','duplicate_linked')
           AND ($5::text IS NULL OR c.category=$5)
       ), clustered AS (
         SELECT *,ST_ClusterDBSCAN(point,$3,$4) OVER (PARTITION BY category) AS cluster_id
         FROM filtered
       ), summaries AS (
         SELECT category,label,cluster_id,count(*)::int AS reports,
           count(*) FILTER(WHERE priority_level='critical')::int AS critical,
           count(*) FILTER(WHERE priority_level='high')::int AS high,
           count(*) FILTER(WHERE status='resolved')::int AS resolved,
           min(created_at)::date AS first_report,max(created_at)::date AS last_report,
           ST_Centroid(ST_Collect(point)) AS center
         FROM clustered WHERE cluster_id IS NOT NULL
         GROUP BY category,label,cluster_id HAVING count(*) >= $4
       )
       SELECT category,label AS "categoryLabel",reports,critical,high,resolved,first_report AS "firstReport",last_report AS "lastReport",
         ST_Y(ST_Transform(center,4326))::float AS latitude,ST_X(ST_Transform(center,4326))::float AS longitude,
         CASE WHEN critical>0 OR reports >= $4*3 THEN 'critical' WHEN high>0 OR reports >= $4*2 THEN 'high' ELSE 'medium' END AS "priorityIndicator"
       FROM summaries ORDER BY critical DESC,high DESC,reports DESC LIMIT 500`,
      [start,endExclusive,epsilon,minimumReports,filters.category??null],
    );
    return {
      algorithm:'PostGIS ST_ClusterDBSCAN',
      distanceModel:'Clusters use projected Web Mercator coordinates and the configured meter radius; this is suitable for local area clustering, not a survey measurement.',
      filters:{from:start,to:to.toISOString().slice(0,10),category:filters.category??null,epsilonMeters:epsilon,minimumReports},
      clusterCount:rows.length,
      clusters:rows,
      insufficientData:rows.length===0,
    };
  }

  async routePlan(filters: RoutePlanDto) {
    const workers=await this.db.query(`SELECT id,full_name AS "fullName" FROM users WHERE id=$1 AND role='field_worker' AND status='active'`,[filters.workerId]);
    if(!workers[0])throw new NotFoundException('Active field worker not found.');
    const tasks=await this.db.query(`SELECT c.id,c.reference,c.title,c.status,c.priority_level AS "priorityLevel",c.category,
      ST_Y(c.location::geometry)::float AS latitude,ST_X(c.location::geometry)::float AS longitude,
      EXISTS(SELECT 1 FROM assignments a WHERE a.complaint_id=c.id AND a.worker_id=$1 AND a.status='active' AND a.accepted_at IS NOT NULL) AS accepted
      FROM complaints c JOIN assignments a ON a.complaint_id=c.id
      WHERE a.worker_id=$1 AND a.status='active' AND c.status IN ('assigned','in_progress','blocked','pending_verification')
      ORDER BY CASE c.priority_level WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,c.created_at ASC LIMIT 100`,[filters.workerId]);
    const remaining=[...tasks];const ordered:Record<string,unknown>[]=[];let current={latitude:filters.latitude,longitude:filters.longitude};let totalMeters=0;
    while(remaining.length&&ordered.length<30){
      let bestIndex=0;let bestDistance=Number.POSITIVE_INFINITY;
      for(let index=0;index<remaining.length;index+=1){const row=remaining[index] as {latitude:number;longitude:number};const distance=this.haversine(current.latitude,current.longitude,Number(row.latitude),Number(row.longitude));if(distance<bestDistance){bestDistance=distance;bestIndex=index;}}
      const [next]=remaining.splice(bestIndex,1);const row=next as Record<string,unknown>&{latitude:number;longitude:number};
      const distance=Math.round(bestDistance);totalMeters+=distance;ordered.push({...row,stop:ordered.length+1,distanceFromPreviousMeters:distance});current={latitude:Number(row.latitude),longitude:Number(row.longitude)};
    }
    return {worker:workers[0],start:{latitude:filters.latitude,longitude:filters.longitude},sequence:ordered,totalStraightLineMeters:totalMeters,remainingTasks:remaining.length,
      method:'Greedy nearest-neighbor ordering using Haversine distance between stored coordinates.',
      limitation:'This is a proximity sequence, not a road route. It does not account for roads, traffic, closures, vehicle type or travel time. Confirm a safe route with a current navigation source.'};
  }

  async predictiveMaintenance() {
    const monthly=await this.db.query(`WITH months AS (
        SELECT generate_series(date_trunc('month',now())-interval '48 months',date_trunc('month',now())-interval '1 month','1 month')::date AS month
      ), categories AS (SELECT key,label FROM issue_categories WHERE active=true), counts AS (
        SELECT category,date_trunc('month',created_at)::date AS month,count(*)::int AS reports
        FROM complaints WHERE created_at>=date_trunc('month',now())-interval '48 months' AND created_at<date_trunc('month',now())
          AND status NOT IN ('rejected','duplicate_linked') GROUP BY category,2
      ) SELECT c.key AS category,c.label,m.month,COALESCE(x.reports,0)::int AS reports
        FROM categories c CROSS JOIN months m LEFT JOIN counts x ON x.category=c.key AND x.month=m.month ORDER BY c.label,m.month`);
    const areas=await this.db.query(`WITH cells AS (
        SELECT ST_SnapToGrid(ST_Transform(location::geometry,3857),1000,1000) AS cell,count(*)::int AS reports,
          count(*) FILTER(WHERE priority_level IN ('high','critical'))::int AS high_priority,
          count(DISTINCT category)::int AS categories
        FROM complaints WHERE created_at>=now()-interval '12 months' AND status NOT IN ('rejected','duplicate_linked')
        GROUP BY 1 HAVING count(*)>=3
      ) SELECT ST_Y(ST_Transform(ST_Translate(cell,500,500),4326))::float AS latitude,
        ST_X(ST_Transform(ST_Translate(cell,500,500),4326))::float AS longitude,reports,high_priority AS "highPriority",categories,
        CASE WHEN high_priority>=3 OR reports>=10 THEN 'high' WHEN reports>=6 THEN 'moderate' ELSE 'emerging' END AS "riskEstimate"
        FROM cells ORDER BY reports DESC LIMIT 30`);
    const byCategory=new Map<string,{category:string;label:string;values:number[]}>();
    for(const row of monthly as Array<{category:string;label:string;month:Date|string;reports:number|string}>){
      const entry=byCategory.get(row.category)??{category:row.category,label:row.label,values:[]};entry.values.push(Number(row.reports));byCategory.set(row.category,entry);
    }
    const categories=[...byCategory.values()].map(entry=>{
      const values=entry.values;const recent=values.slice(-6).reduce((sum,value)=>sum+value,0);const previous=values.slice(-12,-6).reduce((sum,value)=>sum+value,0);
      const forecasts=[] as Array<{month:string;expectedReports:number}>;
      for(let step=0;step<3;step+=1){const index=values.length+step;const samples=[12,24,36].map(offset=>values[index-offset]).filter(value=>value!==undefined);forecasts.push({month:this.monthOffset(step),expectedReports:samples.length?Math.round((samples.reduce((sum,value)=>sum+value,0)/samples.length)*10)/10:0});}
      const testStart=Math.max(36,values.length-6);let seasonalError=0;let naiveError=0;let evaluated=0;
      for(let index=testStart;index<values.length;index+=1){const samples=[12,24,36].map(offset=>values[index-offset]).filter(value=>value!==undefined);if(!samples.length||values[index-1]===undefined)continue;const seasonal=samples.reduce((sum,value)=>sum+value,0)/samples.length;seasonalError+=Math.abs(values[index]-seasonal);naiveError+=Math.abs(values[index]-values[index-1]);evaluated+=1;}
      const supported=values.length>=48&&values.reduce((sum,value)=>sum+value,0)>=12&&evaluated>=6;
      return {category:entry.category,label:entry.label,historyReports:values.reduce((sum,value)=>sum+value,0),monthsWithReports:values.filter(value=>value>0).length,recentSixMonthReports:recent,previousSixMonthReports:previous,
        trend:recent>previous?'increasing':recent<previous?'decreasing':'stable',recurring:values.filter(value=>value>0).length>=6,
        forecast:supported?forecasts:null,
        evaluation:supported?{holdoutMonths:evaluated,seasonalNaiveMae:Math.round((seasonalError/evaluated)*100)/100,lastMonthBaselineMae:Math.round((naiveError/evaluated)*100)/100}:null};
    }).sort((a,b)=>b.historyReports-a.historyReports);
    const supported=categories.filter(item=>item.forecast!==null).length;
    return {period:'48 complete calendar months; area clusters use the most recent 12 months.',sufficientHistory:supported>0,minimumHistoryMonths:48,
      method:'For categories with sufficient records, forecasts use the mean of matching calendar months from the previous one to three years. Evaluation holds out the most recent six months and compares mean absolute error with a last-month baseline.',
      limitations:['Counts describe stored CivicSignal complaints, not confirmed asset failures or repair history.','The seasonal-naive forecast is a simple planning signal; it does not account for population, exposure, weather, maintenance completion, reporting changes or external events.','Risk areas are 1 km grid summaries of recent stored reports and are not infrastructure inspections.'],
      categories,areaClusters:areas,insufficientData:supported===0};
  }

  private haversine(lat1:number,lon1:number,lat2:number,lon2:number):number{
    const radians=(degrees:number)=>degrees*Math.PI/180;const dLat=radians(lat2-lat1);const dLon=radians(lon2-lon1);
    const a=Math.sin(dLat/2)**2+Math.cos(radians(lat1))*Math.cos(radians(lat2))*Math.sin(dLon/2)**2;
    return 6_371_000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
  }

  private monthOffset(offset:number):string{
    const current=new Date();const month=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+offset,1));return month.toISOString().slice(0,7);
  }

  private csvCell(value: unknown): string {
    let text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g,'""')}"`;
  }
}
