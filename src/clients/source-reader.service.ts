import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClassConstructor } from 'class-transformer';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../common/errors/api-error';
import { ValidationFailed, parseAs } from '../common/validation/parse-as';
import type { AppConfig } from '../config/app-config';
import { outboundTraceparent } from '../observability/correlation';
import { Logger, errorCode } from '../observability/logging';
import { Metrics } from '../observability/metrics';
import type { Answer } from './interfaces/answer.interface';
import type { Source } from './interfaces/source.interface';
import { ServiceTokenClient } from './service-token.client';

/**
 * One read from another service's contract, shared by the four source clients.
 * Every call names the gym in `X-Virtue-Tenant-Id` with a service token for
 * the source's audience - except where the staff session is forwarded. One
 * attempt within the caller's timeout: Reporting degrades instead of retrying.
 * No answer, a 5xx, anything but a 200, or a 200 whose body cannot be read as
 * the expected answer is `503 dependency-unavailable`.
 * Never called inside a transaction.
 */
@Injectable()
export class SourceReader {
  private readonly log = new Logger('dependency');

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly tokens: ServiceTokenClient,
    private readonly metrics: Metrics,
  ) {}

  /** `session` is a staff session to forward instead of a service token; a `body` makes it a POST. */
  async read<T extends object>(dto: ClassConstructor<T>, source: Source, path: string, tenantId: string, timeoutMs: number, opts: { session?: string; body?: unknown } = {}): Promise<T> {
    let answer: Answer;
    try {
      const authorization = `Bearer ${opts.session ?? (await this.tokens.token(source))}`;
      answer = await this.once(source, `${this.base(source)}${path}`, timeoutMs, {
        authorization,
        ...(opts.session ? {} : { 'X-Virtue-Tenant-Id': tenantId }),
      }, opts.body);
    } catch (err) {
      this.metrics.source(source, 'unavailable');
      throw err;
    }
    if (answer.status !== 200) {
      this.metrics.source(source, 'refused');
      throw ApiError.dependencyUnavailable();
    }
    let body: T;
    try {
      body = parseAs(dto, answer.body);
    } catch (err) {
      if (!(err instanceof ValidationFailed)) throw err;
      this.metrics.source(source, 'refused');
      this.log.warn(`${source} answer unreadable`, { detail: err.fields.join(', ') });
      throw ApiError.dependencyUnavailable();
    }
    this.metrics.source(source, 'ok');
    return body;
  }

  private base(source: Source): string {
    const key = { people: 'PEOPLE_BASE_URL', organization: 'ORGANIZATION_BASE_URL', billing: 'BILLING_BASE_URL', audit: 'AUDIT_BASE_URL' } as const;
    return this.config.get(key[source], { infer: true });
  }

  private async once(source: Source, url: string, timeoutMs: number, headers: Record<string, string>, body: unknown): Promise<Answer> {
    try {
      const res = await firstValueFrom(
        this.http.request({
          url,
          method: body === undefined ? 'GET' : 'POST',
          data: body,
          headers: {
            ...headers,
            traceparent: outboundTraceparent(),
            accept: 'application/json',
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          validateStatus: () => true,
          signal: AbortSignal.timeout(timeoutMs),
        }),
      );
      if (res.status < 500) {
        const data: unknown = res.data;
        return { status: res.status, body: typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {} };
      }
      this.log.warn(`${source} answered ${res.status}`, { detail: '0' });
    } catch (err) {
      this.log.warn(`${source} unreachable`, { detail: errorCode(err) });
    }
    throw ApiError.dependencyUnavailable();
  }
}
