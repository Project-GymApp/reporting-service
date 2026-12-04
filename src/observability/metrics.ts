import { Injectable } from '@nestjs/common';
import { Counter, Registry } from 'prom-client';

/** No tenant label (as 005-008). Labels are closed sets. */
@Injectable()
export class Metrics {
  readonly registry = new Registry();

  private readonly sources = new Counter({
    name: 'reporting_source_calls_total',
    help: 'Calls to a source by outcome',
    labelNames: ['source', 'outcome'] as const,
    registers: [this.registry],
  });

  private readonly exports = new Counter({
    name: 'reporting_exports_total',
    help: 'Exports finished, by report, format and outcome',
    labelNames: ['report', 'format', 'outcome'] as const,
    registers: [this.registry],
  });

  source(source: 'people' | 'organization' | 'billing' | 'audit' | 'auth', outcome: 'ok' | 'refused' | 'unavailable'): void {
    this.sources.inc({ source, outcome });
  }

  exported(report: string, format: string, outcome: 'ready' | 'failed'): void {
    this.exports.inc({ report, format, outcome });
  }

  scrape(): Promise<string> {
    return this.registry.metrics();
  }
}
