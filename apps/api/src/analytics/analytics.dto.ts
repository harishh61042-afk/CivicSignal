import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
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

export class HotspotFilterDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsIn(ISSUE_CATEGORIES) category?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(100) @Max(5000) epsilonMeters = 500;
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(100) minimumReports = 3;
}

export class RoutePlanDto {
  @IsUUID() workerId!: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude!: number;
}
