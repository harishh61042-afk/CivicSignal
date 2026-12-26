import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class DeletionRequestDto {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class DeletionReviewDto {
  @IsIn(['approve','reject']) decision!: 'approve'|'reject';
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}
