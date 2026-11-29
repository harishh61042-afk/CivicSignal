import { IsBoolean } from 'class-validator';

export class NotificationPreferenceDto {
  @IsBoolean() inApp!: boolean;
  @IsBoolean() email!: boolean;
}
