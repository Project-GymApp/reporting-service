import { IsDateString, IsOptional, IsUUID } from 'class-validator';

/** The dashboard's period and, optionally, one branch. */
export class DashboardQueryDto {
  @IsOptional() @IsDateString({ strict: true }) from?: string;
  @IsOptional() @IsDateString({ strict: true }) to?: string;
  @IsOptional() @IsUUID() branchId?: string;
}
