import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { calculatePriority, IssueCategory } from '../domain';

@Injectable()
export class PriorityService {
  constructor(private readonly db: DataSource) {}

  async calculate(category: IssueCategory, severity: number, safetyImpact: number, infrastructureImpact: number, verifiedReports: number, createdAt: Date) {
    const ageHours = Math.max(0, (Date.now() - createdAt.getTime()) / 3_600_000);
    return calculatePriority({ category, severity, safetyImpact, infrastructureImpact, verifiedReports, ageHours });
  }

  async saveInitial(complaintId: string, result: Awaited<ReturnType<PriorityService['calculate']>>) {
    await this.db.query('UPDATE complaints SET priority_score=$2,priority_level=$3,priority_breakdown=$4::jsonb WHERE id=$1', [complaintId, result.score, result.level, JSON.stringify(result.breakdown)]);
  }
}
