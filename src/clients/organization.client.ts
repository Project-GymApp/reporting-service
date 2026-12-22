import { Injectable } from '@nestjs/common';
import type { BranchRow, Configuration } from './interfaces/organization.interface';
import { BranchPageDto } from './dto/branch-page.dto';
import { ConfigurationDto } from './dto/configuration.dto';
import type { Page } from './interfaces/page.interface';
import { qs } from './query-string';
import { SourceReader } from './source-reader.service';

@Injectable()
export class OrganizationClient {
  constructor(private readonly reader: SourceReader) {}

  configuration(tenantId: string, session: string, timeoutMs: number): Promise<Configuration> {
    return this.reader.read(ConfigurationDto, 'organization', '/internal/v1/configuration', tenantId, timeoutMs, { session });
  }

  branches(tenantId: string, cursor: string | undefined, timeoutMs: number): Promise<Page<BranchRow>> {
    return this.reader.read(BranchPageDto, 'organization', `/internal/v1/branches${qs({ limit: 200, cursor })}`, tenantId, timeoutMs);
  }
}
