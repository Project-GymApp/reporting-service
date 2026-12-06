import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Rules held as code (research R-502, R-504, R-508): no DELETE; no table but
 * `exports` and its identifiers-only queue; clients only through withTenant() or asSystem(), and asSystem()
 * only where no single gym applies; sources reached only through src/clients;
 * and no source called while a transaction is open (001 FR-242).
 */
const SRC = join(__dirname, '..', '..', 'src');
const MIGRATIONS = join(__dirname, '..', '..', 'src', 'database', 'migrations', 'sql');

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p, ext) : ext.test(f) ? [p] : [];
  });
}

const sources = files(SRC, /\.ts$/).map((p) => ({ path: relative(SRC, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }));
const migrations = files(MIGRATIONS, /\.sql$/).map((p) => readFileSync(p, 'utf8')).join('\n');

function callBodies(text: string, name: RegExp): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(name)) {
    let depth = 0;
    let quote: string | null = null;
    const start = m.index! + m[0].length - 1;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === '`') quote = c;
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) {
        out.push(text.slice(start, i + 1));
        break;
      }
    }
  }
  return out;
}

describe('architecture', () => {
  it('has no DELETE, TRUNCATE or DROP in source or migrations', () => {
    const offenders = [...sources.map((s) => s.text), migrations].filter((t) => /\b(DELETE\s+FROM|TRUNCATE\s|DROP\s+TABLE|GRANT[^;]*\bDELETE\b)/i.test(t));
    expect(offenders).toEqual([]);
  });

  it('creates no table but exports and its queue: no business figure is stored (FR-013)', () => {
    expect([...migrations.matchAll(/CREATE TABLE (\w+)/gi)].map((m) => m[1])).toEqual(['exports', 'export_jobs']);
  });

  it('serves no DELETE route', () => {
    expect(sources.filter(({ text }) => /@(Delete|All)\(/.test(text)).map((s) => s.path)).toEqual([]);
  });

  it('uses asSystem only in the export worker, the retention sweeper and readiness', () => {
    const users = sources.filter(({ path, text }) => path !== 'database/db.ts' && /\basSystem\(/.test(text)).map((s) => s.path).sort();
    expect(users).toEqual(['exports/export-retention.sweeper.ts', 'exports/export.worker.ts', 'health/database-health.indicator.ts']);
  });

  it('reaches other services only through src/clients, over HttpService', () => {
    expect(
      sources
        .filter(({ path, text }) => !path.startsWith('clients/') && /(\bfetch\(|@nestjs\/axios|from 'axios')/.test(text))
        .map((s) => s.path),
    ).toEqual([]);
  });

  it('calls no source inside a transaction (001 FR-242)', () => {
    const outbound = /\b(this\.(people|organization|billing|audit|reader|http)\b|this\.reports\.build|tokens\.token\(|fetch\()/;
    const offenders = sources.flatMap(({ path, text }) =>
      callBodies(text, /\b(withTenant|asSystem)\(/g).filter((b) => outbound.test(b)).map(() => path));
    expect(offenders).toEqual([]);
  });
});
