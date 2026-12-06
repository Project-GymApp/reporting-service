import { Type } from 'class-transformer';
import { IsIn, IsOptional, ValidateNested } from 'class-validator';
import type { ReportKind } from '../../common/interfaces/report-kind.interface';
import { ExportFiltersDto } from './export-filters.dto';

/** A request to export one report in one format. */
export class ExportRequestDto {
  @IsIn(['PAYMENTS', 'MEMBERSHIPS', 'CLIENTS', 'BRANCHES']) report!: ReportKind;
  @IsIn(['XLSX', 'PDF']) format!: 'XLSX' | 'PDF';
  @IsOptional() @ValidateNested() @Type(() => ExportFiltersDto) filters?: ExportFiltersDto;
}
