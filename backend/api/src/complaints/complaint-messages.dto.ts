import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SendComplaintMessageDto {
  @IsOptional() @IsString() @MaxLength(4000) body?: string;
}
