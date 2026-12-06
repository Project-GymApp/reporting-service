import { Controller, Get, Query, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app-config';
import { type ReportKind } from '../common/interfaces/report-kind.interface';
import { REPORT_FIGURE, assertMay, can } from '../common/permissions';
import { type AuthenticatedRequest, type Session } from '../common/interfaces/session.interface';
import { Authenticated } from '../common/decorators/authenticated.decorator';
import { ReportQueryDto } from './dto/report-query.dto';
import type { ReportInput } from './interfaces/report-input.interface';
import { ReportsService } from './reports.service';

/** The four report screens: a page of rows each, after the permission for its figure. */
@Controller('api/v1/reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  private async run(kind: ReportKind, s: Session, q: ReportQueryDto, needsPeriod: boolean) {
    assertMay(s, REPORT_FIGURE[kind]);
    const period = needsPeriod ? await this.reports.period(s, q.from, q.to) : null;
    const input: ReportInput = { tenantId: s.tenantId, period, branchId: q.branchId, status: q.status, mainBranchId: q.mainBranchId };
    const report = await this.reports.build(kind, input, { limit: q.limit ?? 50, cursor: q.cursor, maxRows: this.config.get('EXPORT_MAX_ROWS', { infer: true }) },
      kind !== 'MEMBERSHIPS' || can(s, 'membershipsReportNames'));
    return { ...report, period: period && { from: period.from, to: period.to, timezone: period.timezone } };
  }

  @Get('payments')
  @Authenticated()
  payments(@Query() q: ReportQueryDto, @Req() req: AuthenticatedRequest) {
    return this.run('PAYMENTS', req.auth, q, true);
  }

  @Get('memberships')
  @Authenticated()
  memberships(@Query() q: ReportQueryDto, @Req() req: AuthenticatedRequest) {
    return this.run('MEMBERSHIPS', req.auth, q, true);
  }

  @Get('clients')
  @Authenticated()
  clients(@Query() q: ReportQueryDto, @Req() req: AuthenticatedRequest) {
    return this.run('CLIENTS', req.auth, q, false);
  }

  @Get('branches')
  @Authenticated()
  branches(@Query() q: ReportQueryDto, @Req() req: AuthenticatedRequest) {
    return this.run('BRANCHES', req.auth, q, true);
  }
}
