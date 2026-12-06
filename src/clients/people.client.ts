import { Injectable } from '@nestjs/common';
import { ClientCountsDto } from './dto/client-counts.dto';
import { ClientPageDto } from './dto/client-page.dto';
import { SummariesDto } from './dto/summaries.dto';
import type { Page } from './interfaces/page.interface';
import type { ClientCount, ClientRow, Names } from './interfaces/people.interface';
import { qs } from './query-string';
import { SourceReader } from './source-reader.service';

const SUMMARY_BATCH = 500;

/** People's client lists, counts and the names of clients and staff. */
@Injectable()
export class PeopleClient {
  constructor(private readonly reader: SourceReader) {}

  /** Names of clients and staff, batched by 500. Unknown ids are simply absent. */
  async names(tenantId: string, clientIds: string[], staffIds: string[], timeoutMs: number): Promise<Names> {
    const out: Names = { clients: new Map(), staff: new Map() };
    const c = [...new Set(clientIds)];
    const s = [...new Set(staffIds)];
    for (let i = 0; i < Math.max(c.length, s.length); i += SUMMARY_BATCH) {
      const body = { clientIds: c.slice(i, i + SUMMARY_BATCH), staffIds: s.slice(i, i + SUMMARY_BATCH) };
      const r = await this.reader.read(SummariesDto, 'people', '/internal/v1/people/summaries', tenantId, timeoutMs, { body });
      for (const x of r.clients ?? []) out.clients.set(x.clientId, x.displayName);
      for (const x of r.staff ?? []) out.staff.set(x.staffId, x.displayName);
    }
    return out;
  }

  /** A page of the gym's clients. */
  clients(tenantId: string, q: { status?: string; mainBranchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Page<ClientRow>> {
    return this.reader.read(ClientPageDto, 'people', `/internal/v1/clients${qs(q)}`, tenantId, timeoutMs);
  }

  /** Client counts, per main branch or overall. */
  clientCounts(tenantId: string, groupBy: 'mainBranch' | 'none', timeoutMs: number): Promise<{ groups: ClientCount[] }> {
    return this.reader.read(ClientCountsDto, 'people', `/internal/v1/clients/counts${qs({ groupBy })}`, tenantId, timeoutMs);
  }
}
