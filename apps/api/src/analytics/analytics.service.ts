import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AnalyticsFilterDto } from './analytics.dto';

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

  private csvCell(value: unknown): string {
    let text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g,'""')}"`;
  }
}
