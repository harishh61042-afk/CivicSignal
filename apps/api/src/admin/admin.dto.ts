import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ISSUE_CATEGORIES } from '../domain';

export class CreateWorkerDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(2) @MaxLength(160) fullName!: string;
  @IsUUID() departmentId!: string;
  @IsArray() @ArrayMaxSize(8) @IsIn(ISSUE_CATEGORIES,{ each: true }) specializations!: string[];
  @IsOptional() @IsString() @MaxLength(180) serviceArea?: string;
}

export class UpdateWorkerDto {
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(8) @IsIn(ISSUE_CATEGORIES,{ each: true }) specializations?: string[];
  @IsOptional() @IsIn(['available','busy','unavailable']) availability?: 'available'|'busy'|'unavailable';
  @IsOptional() @IsString() @MaxLength(180) serviceArea?: string;
}

export class CreateDepartmentDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}

export class UpdateCategoryDto {
  @IsUUID() departmentId!: string;
}

export class OptionalDateDto {
  @Type(() => String) @IsOptional() start?: string;
}
