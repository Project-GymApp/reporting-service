import { Injectable } from '@nestjs/common';
import type { Activity } from './interfaces/audit.interface';
import { ActivityPageDto } from './dto/activity-page.dto';
import type { Page } from './interfaces/page.interface';
import { qs } from './query-string';
import { SourceReader } from './source-reader.service';

/** Audit's recent activity. */
@Injectable()
export class AuditClient {
  constructor(private readonly reader: SourceReader) {}

  /** The gym's recent activity. */
  activity(tenantId: string, limit: number, timeoutMs: number): Promise<Page<Activity>> {
    return this.reader.read(ActivityPageDto, 'audit', `/internal/v1/activity${qs({ limit })}`, tenantId, timeoutMs);
  }
}
