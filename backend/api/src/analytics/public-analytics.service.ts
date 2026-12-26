import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

const minimumGroupSize = 5;
const maximumRangeDays = 5 * 366;

@Injectable()
export class PublicAnalyticsService {
  constructor(private readonly db: DataSource) {}

  async overview(fromValue?: string, toValue?: string) {
    const today = new Date();
    const to = this.parseDate(toValue) ?? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const from = this.parseDate(fromValue) ?? new Date(to.getTime() - 365 * 24 * 60 * 60 * 1000);
    if (from > to) throw new BadRequestException('The start date must be on or before the end date.');
    if ((to.getTime() - from.getTime()) / 86_400_000 > maximumRangeDays) throw new BadRequestException('Choose a date range of five years or less.');

    const start = from.toISOString().slice(0, 10);
    const endExclusive = new Date(to.getTime() + 86_400_000).toISOString().slice(0, 10);
    const params = [start, endExclusive, minimumGroupSize];
    const [summaryRows, departments, categories, monthly, cells] = await Promise.all([
      this.db.query(
        `SELECT count(*)::int AS total,
          count(*) FILTER (WHERE status='resolved')::int AS resolved,
          count(*) FILTER (WHERE status NOT IN ('resolved','rejected','duplicate_linked'))::int AS pending,
          round((avg(extract(epoch FROM (resolved_at-created_at))/3600) FILTER (WHERE resolved_at IS NOT NULL))::numeric,1) AS "averageResolutionHours"
         FROM complaints WHERE created_at >= $1::date AND created_at < $2::date AND status <> 'duplicate_linked'`, params.slice(0, 2)),
      this.db.query(
        `SELECT COALESCE(d.name,'Unassigned department') AS department,count(*)::int AS total,
          count(*) FILTER (WHERE c.status='resolved')::int AS resolved
         FROM complaints c JOIN issue_categories ic ON ic.key=c.category LEFT JOIN departments d ON d.id=ic.department_id
         WHERE c.created_at >= $1::date AND c.created_at < $2::date AND c.status <> 'duplicate_linked'
         GROUP BY COALESCE(d.name,'Unassigned department') HAVING count(*) >= $3 ORDER BY total DESC,department`, params),
      this.db.query(
        `SELECT c.category,ic.label AS label,count(*)::int AS total,
          count(*) FILTER (WHERE c.status='resolved')::int AS resolved
         FROM complaints c JOIN issue_categories ic ON ic.key=c.category
         WHERE c.created_at >= $1::date AND c.created_at < $2::date AND c.status <> 'duplicate_linked'
         GROUP BY c.category,ic.label HAVING count(*) >= $3 ORDER BY total DESC,ic.label`, params),
      this.db.query(
        `SELECT date_trunc('month',created_at)::date AS month,count(*)::int AS reported,
          count(*) FILTER (WHERE status='resolved')::int AS resolved
         FROM complaints WHERE created_at >= $1::date AND created_at < $2::date AND status <> 'duplicate_linked'
         GROUP BY 1 HAVING count(*) >= $3 ORDER BY 1`, params),
      this.db.query(
        `WITH public_cells AS (
           SELECT ST_SnapToGrid(ST_Transform(c.location::geometry,3857),1000,1000) AS cell,
             count(*)::int AS total,
             count(*) FILTER (WHERE c.status='resolved')::int AS resolved
           FROM complaints c
           WHERE c.created_at >= $1::date AND c.created_at < $2::date AND c.status <> 'duplicate_linked'
           GROUP BY 1 HAVING count(*) >= $3
         )
         SELECT ST_Y(ST_Transform(ST_Translate(cell,500,500),4326))::float AS latitude,
           ST_X(ST_Transform(ST_Translate(cell,500,500),4326))::float AS longitude,total,resolved
         FROM public_cells ORDER BY total DESC LIMIT 500`, params),
    ]);

    const row = summaryRows[0] as { total: number; resolved: number; pending: number; averageResolutionHours: number | string | null };
    const total = Number(row.total);
    return {
      period: { from: start, to: to.toISOString().slice(0, 10) },
      minimumGroupSize,
      metrics: total >= minimumGroupSize ? {
        total,
        resolved: Number(row.resolved),
        pending: Number(row.pending),
        resolutionRate: total ? Math.round((Number(row.resolved) / total) * 1000) / 10 : 0,
        averageResolutionHours: row.averageResolutionHours === null ? null : Number(row.averageResolutionHours),
      } : null,
      departments,
      categories,
      monthly,
      mapCells: cells,
      insufficientData: total < minimumGroupSize,
      notice: 'Academic project statistics aggregated from stored CivicSignal reports. Counts below the minimum group size are suppressed. This is not an official municipal service report.',
    };
  }

  private parseDate(value?: string): Date | null {
    if (!value) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequestException('Enter a valid calendar date.');
    return date;
  }
}
