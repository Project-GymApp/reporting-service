import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min, ValidateNested } from 'class-validator';
import type { Response } from 'express';
import { decodeCursor, encodeCursor } from '../common/concurrency';
import { ApiError } from '../common/error.filter';
import { withTenant } from '../database/db';
import { ReportsService } from '../reports/reports.service';
import { type ReportKind, REPORT_FIGURE, assertMay, can } from '../security/permissions';
import { type AuthenticatedRequest, Authenticated, type Session } from '../security/session.guard';

/**
 * Taking a report out of Virtue (US3, FR-008-FR-011). A request is checked,
 * its period resolved now (an export may run after the session has expired -
 * research R-507), recorded and answered at once; the worker produces the file.
 * The download checks permissions again, with the current session.
 */
export class ExportFiltersDto {
  @IsOptional() @IsDateString({ strict: true }) from?: string;
  @IsOptional() @IsDateString({ strict: true }) to?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsIn(['ACTIVE', 'INACTIVE']) status?: 'ACTIVE' | 'INACTIVE';
  @IsOptional() @IsUUID() mainBranchId?: string;
}

export class ExportRequestDto {
  @IsIn(['PAYMENTS', 'MEMBERSHIPS', 'CLIENTS', 'BRANCHES']) report!: ReportKind;
  @IsIn(['XLSX', 'PDF']) format!: 'XLSX' | 'PDF';
  @IsOptional() @ValidateNested() @Type(() => ExportFiltersDto) filters?: ExportFiltersDto;
}

export class ExportListDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{1,300}$/) cursor?: string;
}

interface Row {
  id: string;
  report: ReportKind;
  format: 'XLSX' | 'PDF';
  state: string;
  failure: string | null;
  requested_by_staff_id: string;
  requested_at: Date;
  completed_at: Date | null;
  row_count: number | null;
  file_name: string | null;
}

const view = (r: Row) => ({
  exportId: r.id,
  report: r.report,
  format: r.format,
  state: r.state,
  failure: r.failure,
  requestedBy: r.requested_by_staff_id,
  requestedAt: r.requested_at.toISOString(),
  completedAt: r.completed_at?.toISOString() ?? null,
  rowCount: r.row_count,
});

const COLUMNS = 'id, report, format, state, failure, requested_by_staff_id, requested_at, completed_at, row_count, file_name';

@Injectable()
export class ExportsService {
  constructor(private readonly reports: ReportsService) {}

  async request(s: Session, dto: ExportRequestDto) {
    assertMay(s, REPORT_FIGURE[dto.report]);
    const f = dto.filters ?? {};
    const period = dto.report === 'CLIENTS' ? null : await this.reports.period(s, f.from, f.to);
    const parameters = {
      filters: { branchId: f.branchId, status: f.status, mainBranchId: f.mainBranchId },
      period,
      // What the requester may see now is what the file holds (Q1).
      withNames: dto.report !== 'MEMBERSHIPS' || can(s, 'membershipsReportNames'),
    };
    const id = randomUUID();
    await withTenant(s.tenantId, async (tx) => {
      await tx.query(
        `INSERT INTO exports (id, tenant_id, requested_by_staff_id, report, format, parameters) VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, s.tenantId, s.staffId, dto.report, dto.format, JSON.stringify(parameters)],
      );
      await tx.query('INSERT INTO export_jobs (export_id, tenant_id) VALUES ($1, $2)', [id, s.tenantId]);
    });
    return { exportId: id, state: 'PENDING' };
  }

  /** The gym's exports the session may see, newest first. */
  async list(s: Session, q: ExportListDto) {
    const limit = q.limit ?? 50;
    const after = decodeCursor(q.cursor);
    const visible = (Object.keys(REPORT_FIGURE) as ReportKind[]).filter((k) => can(s, REPORT_FIGURE[k]));
    return withTenant(s.tenantId, async (tx) => {
      const { rows } = await tx.query<Row>(
        `SELECT ${COLUMNS} FROM exports
          WHERE report = ANY($1::text[]) AND ($2::timestamptz IS NULL OR (requested_at, id) < ($2, $3::uuid))
          ORDER BY requested_at DESC, id DESC LIMIT $4`,
        [visible, after ? new Date(after[0]) : null, after?.[1] ?? null, limit + 1],
      );
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      return { items: page.map(view), nextCursor: rows.length > limit && last ? encodeCursor(last.requested_at.toISOString(), last.id) : null };
    });
  }

  async get(s: Session, id: string) {
    return view(await this.find(s, id));
  }

  async file(s: Session, id: string): Promise<{ name: string; format: 'XLSX' | 'PDF'; file: Buffer }> {
    const row = await this.find(s, id);
    if (row.state === 'EXPIRED') throw new ApiError(410, 'expired', 'This export has expired; export the report again');
    if (row.state === 'FAILED') throw ApiError.conflict('export-failed', 'This export failed', { failure: row.failure });
    if (row.state !== 'READY') throw ApiError.conflict('not-ready', 'This export is not ready yet');
    const { rows } = await withTenant(s.tenantId, (tx) => tx.query<{ file: Buffer }>('SELECT file FROM exports WHERE id = $1', [id]));
    return { name: row.file_name!, format: row.format, file: rows[0].file };
  }

  /** Unknown, or another gym's - one answer; then the permission for its report. */
  private async find(s: Session, id: string): Promise<Row> {
    const { rows } = await withTenant(s.tenantId, (tx) => tx.query<Row>(`SELECT ${COLUMNS} FROM exports WHERE id = $1`, [id]));
    if (!rows[0]) throw ApiError.notFound();
    assertMay(s, REPORT_FIGURE[rows[0].report]);
    return rows[0];
  }
}

const TYPES = { XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', PDF: 'application/pdf' } as const;

/** contracts/staff-api.md - exports. */
@Controller('api/v1/exports')
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Post()
  @HttpCode(202)
  @Authenticated()
  request(@Body() dto: ExportRequestDto, @Req() req: AuthenticatedRequest) {
    return this.exportsService.request(req.auth, dto);
  }

  @Get()
  @Authenticated()
  list(@Query() q: ExportListDto, @Req() req: AuthenticatedRequest) {
    return this.exportsService.list(req.auth, q);
  }

  @Get(':id')
  @Authenticated()
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.exportsService.get(req.auth, id);
  }

  @Get(':id/file')
  @Authenticated()
  async file(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Res() res: Response) {
    const f = await this.exportsService.file(req.auth, id);
    res
      .status(200)
      .set({ 'Content-Type': TYPES[f.format], 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store' })
      .send(f.file);
  }
}

@Module({ controllers: [ExportsController], providers: [ExportsService] })
export class ExportsModule {}
