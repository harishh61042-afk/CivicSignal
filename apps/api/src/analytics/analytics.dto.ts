import { IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { COMPLAINT_STATUSES, ISSUE_CATEGORIES } from '../domain';

export class AnalyticsFilterDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() departmentId?: string;
  @IsOptional() @IsIn(ISSUE_CATEGORIES) category?: string;
  @IsOptional() @IsIn(['low','medium','high','critical']) priority?: string;
  @IsOptional() @IsIn(COMPLAINT_STATUSES) status?: string;
  @IsOptional() @IsString() @MaxLength(120) search?: string;
}
