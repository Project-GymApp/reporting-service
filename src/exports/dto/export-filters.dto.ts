import { IsDateString, IsIn, IsOptional, IsUUID } from 'class-validator';

export class ExportFiltersDto {
  @IsOptional() @IsDateString({ strict: true }) from?: string;
  @IsOptional() @IsDateString({ strict: true }) to?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(['ACTIVE', 'INACTIVE']) status?: 'ACTIVE' | 'INACTIVE';
  @IsOptional() @IsUUID() mainBranchId?: string;
}
