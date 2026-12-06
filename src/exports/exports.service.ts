import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { decodeCursor, encodeCursor } from '../common/concurrency';
import { ApiError } from '../common/errors/api-error';
import { TenantTransaction } from '../database/tenant-transaction.service';
import { ReportsService } from '../reports/reports.service';
import { type ReportKind } from '../common/interfaces/report-kind.interface';
import { REPORT_FIGURE, assertMay, can } from '../common/permissions';
import type { Session } from '../common/interfaces/session.interface';
import type { ExportListDto } from './dto/export-list.dto';
import type { ExportRequestDto } from './dto/export-request.dto';
import { Export } from './entities/export.entity';
import { ExportJob } from './entities/export-job.entity';
import type { ExportParameters } from './interfaces/export-parameters.interface';

/** What a listing reads: never the file, never the parameters. */
const LISTED = ['id', 'report', 'format', 'state', 'failure', 'requestedByStaffId', 'requestedAt', 'completedAt', 'rowCount', 'fileName'].map((f) => `e.${f}`);

const listed = (em: EntityManager) => em.createQueryBuilder(Export, 'e').select(LISTED);

const view = (e: Export) => ({
  exportId: e.id,
  report: e.report,
  format: e.format,
  state: e.state,
  failure: e.failure,
  requestedBy: e.requestedByStaffId,
  requestedAt: e.requestedAt.toISOString(),
  completedAt: e.completedAt?.toISOString() ?? null,
  rowCount: e.rowCount,
});

/**
 * Taking a report out of Virtue (US3, FR-008-FR-011). A request is checked,
 * its period resolved now (an export may run after the session has expired -
 * research R-507), recorded and answered at once; the worker produces the file.
 * The download checks permissions again, with the current session.
 */
@Injectable()
export class ExportsService {
  constructor(
    private readonly reports: ReportsService,
    private readonly tx: TenantTransaction,
  ) {}

  async request(s: Session, dto: ExportRequestDto) {
    assertMay(s, REPORT_FIGURE[dto.report]);
    const f = dto.filters ?? {};
    const period = dto.report === 'CLIENTS' ? null : await this.reports.period(s, f.from, f.to);
    const parameters: ExportParameters = {
      filters: { branchId: f.branchId, status: f.status, mainBranchId: f.mainBranchId },
      period,
      // What the requester may see now is what the file holds (Q1).
      withNames: dto.report !== 'MEMBERSHIPS' || can(s, 'membershipsReportNames'),
    };
    const id = randomUUID();
    await this.tx.run(s.tenantId, async (em) => {
      await em.insert(Export, { id, tenantId: s.tenantId, requestedByStaffId: s.staffId, report: dto.report, format: dto.format, parameters });
      await em.insert(ExportJob, { exportId: id, tenantId: s.tenantId });
    });
    return { exportId: id, state: 'PENDING' };
  }

  /** The gym's exports the session may see, newest first. */
  async list(s: Session, q: ExportListDto) {
    const limit = q.limit ?? 50;
    const after = decodeCursor(q.cursor);
    const visible = (Object.keys(REPORT_FIGURE) as ReportKind[]).filter((k) => can(s, REPORT_FIGURE[k]));
    return this.tx.run(s.tenantId, async (em) => {
      const query = listed(em).where('e.report = ANY(CAST(:visible AS text[]))', { visible });
      if (after) query.andWhere('(e.requestedAt, e.id) < (:afterAt, CAST(:afterId AS uuid))', { afterAt: new Date(after[0]), afterId: after[1] });
      const rows = await query.orderBy('e.requestedAt', 'DESC').addOrderBy('e.id', 'DESC').limit(limit + 1).getMany();
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      return { items: page.map(view), nextCursor: rows.length > limit && last ? encodeCursor(last.requestedAt.toISOString(), last.id) : null };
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
    const stored = await this.tx.run(s.tenantId, (em) => em.findOne(Export, { where: { id }, select: { file: true } }));
    return { name: row.fileName!, format: row.format, file: stored!.file! };
  }

  /** Unknown, or another gym's - one answer; then the permission for its report. */
  private async find(s: Session, id: string): Promise<Export> {
    const row = await this.tx.run(s.tenantId, (em) => listed(em).where('e.id = :id', { id }).getOne());
    if (!row) throw ApiError.notFound();
    assertMay(s, REPORT_FIGURE[row.report]);
    return row;
  }
}
