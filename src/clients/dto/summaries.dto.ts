import { Type } from 'class-transformer';
import { IsArray, IsOptional, ValidateNested } from 'class-validator';
import { ClientSummaryDto } from './client-summary.dto';
import { StaffSummaryDto } from './staff-summary.dto';

export class SummariesDto {
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ClientSummaryDto) clients?: ClientSummaryDto[] | null;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StaffSummaryDto) staff?: StaffSummaryDto[] | null;
}
