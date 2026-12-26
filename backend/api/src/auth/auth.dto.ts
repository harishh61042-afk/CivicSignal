import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail() @MaxLength(320) email!: string;
  @IsString() @MinLength(2) @MaxLength(160) fullName!: string;
  @IsString() @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/, { message: 'Use 12 or more characters with upper and lower case letters, a number and a symbol.' }) password!: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
}

export class LoginDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(1) @MaxLength(128) password!: string;
}

export class ProfileDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) fullName?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsIn(['en','te','hi']) preferredLanguage?: 'en'|'te'|'hi';
}

export class ChangePasswordDto {
  @IsString() currentPassword!: string;
  @IsString() @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/) newPassword!: string;
}

export class ForgotPasswordDto { @IsEmail() email!: string; }

export class ResetPasswordDto {
  @IsString() @MinLength(32) token!: string;
  @IsString() @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/) password!: string;
}
