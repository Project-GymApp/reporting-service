import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { ActivityDto } from './activity.dto';

/** A page of Audit's recent activity. */
export class ActivityPageDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ActivityDto) items!: ActivityDto[];
  @IsOptional() @IsString() nextCursor!: string | null;
}
