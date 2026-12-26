import { Type } from 'class-transformer';
import { IsNumber, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateSlaPolicyDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.25) @Max(8760) targetHours!: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(8759.75) warningBeforeHours!: number;
  @IsString() @MinLength(8) @MaxLength(1000) reason!: string;
}

export class ExtendDeadlineDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.25) @Max(720) hours!: number;
  @IsString() @MinLength(8) @MaxLength(1000) reason!: string;
}
