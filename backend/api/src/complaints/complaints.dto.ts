import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { COMPLAINT_STATUSES, ISSUE_CATEGORIES } from '../domain';

export class CreateComplaintDto {
  @IsString() @MinLength(5) @MaxLength(180) title!: string;
  @IsString() @MinLength(10) @MaxLength(5000) description!: string;
  @IsIn(ISSUE_CATEGORIES) category!: string;
  @IsOptional() @Transform(({value}) => value === true || value === 'true') @IsBoolean() categoryConfirmed?: boolean;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude!: number;
  @IsOptional() @IsString() @MaxLength(240) landmark?: string;
  @IsOptional() @IsString() @MaxLength(2000) additionalDetails?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(5) severity?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(5) safetyImpact?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(5) infrastructureImpact?: number;
}

export class ListComplaintsDto {
  @IsOptional() @IsIn(COMPLAINT_STATUSES) status?: string;
  @IsOptional() @IsIn(ISSUE_CATEGORIES) category?: string;
  @IsOptional() @IsIn(['low','medium','high','critical']) priority?: string;
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsIn(['created_at','priority_score','status']) sort = 'created_at';
  @IsOptional() @IsIn(['ASC','DESC']) order = 'DESC';
}

export class NearbyComplaintsDto {
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(100) @Max(5000) radius = 1000;
}

export class StatusUpdateDto {
  @IsIn(COMPLAINT_STATUSES) status!: (typeof COMPLAINT_STATUSES)[number];
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class PriorityOverrideDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(100) score!: number;
  @IsString() @MinLength(8) @MaxLength(1000) reason!: string;
}

export class CategoryCorrectionDto {
  @IsIn(ISSUE_CATEGORIES) category!: (typeof ISSUE_CATEGORIES)[number];
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}

export class AssignmentDto {
  @IsString() workerId!: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class FeedbackDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional() @IsBoolean() unresolved?: boolean;
  @IsOptional() @IsString() @MaxLength(1000) comment?: string;
}

export class ProgressDto {
  @IsIn(['in_progress','blocked','pending_verification']) status!: 'in_progress' | 'blocked' | 'pending_verification';
  @IsString() @MinLength(3) @MaxLength(2000) note!: string;
  @IsOptional() @IsIn(['progress','before','after']) evidenceRole?: 'progress' | 'before' | 'after';
}

export class ClassifyDto {
  @IsString() @MinLength(5) @MaxLength(180) title!: string;
  @IsString() @MinLength(10) @MaxLength(5000) description!: string;
}

export class VoiceTranscriptionDto { @IsIn(['en','te','hi']) language!: 'en'|'te'|'hi'; }

export class FollowDto { @IsBoolean() follow!: boolean; }

export class EvidenceReviewDto {
  @IsIn(['accepted','rejected']) decision!: 'accepted'|'rejected';
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}
