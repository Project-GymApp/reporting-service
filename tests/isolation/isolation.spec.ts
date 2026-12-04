import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { appUrl, inTenant, ownerUrl, rawClient } from '../support/db';

/**
 * User Story 4, FR-017: 002's isolation guarantees, ported by name and run as
 * reporting_app through a raw client, so they cannot depend on application code.
 */
const TENANT_TABLES = ['exports'];
const UNTENANTED = ['export_jobs', 'schema_migrations'];

describe('two gyms\' money never meets (US8)', () => {
  let app: Client;
  let owner: Client;
  const gymA = randomUUID();
  const gymB = randomUUID();

  const insertMethod = (c: Client, tenant: string) =>
    c.query(
      `INSERT INTO exports (id, tenant_id, requested_by_staff_id, report, format, parameters) VALUES ($1, $2, $3, 'PAYMENTS', 'XLSX', '{}')`,
      [randomUUID(), tenant, randomUUID()],
    );

  beforeAll(async () => {
    app = await rawClient(appUrl());
    owner = await rawClient(ownerUrl());
    await inTenant(app, gymA, () => insertMethod(app, gymA));
    await inTenant(app, gymB, () => insertMethod(app, gymB));
  });

  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  const seen = (tenant: string | null) =>
    inTenant(app, tenant, async () =>
      (await app.query<{ tenant_id: string }>('SELECT DISTINCT tenant_id FROM exports WHERE tenant_id = ANY($1)', [[gymA, gymB]])).rows.map((r) => r.tenant_id));

  it('database role: reporting_app is not superuser or BYPASSRLS and owns nothing', async () => {
    const { rows } = await owner.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'reporting_app'");
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
    const owned = await owner.query("SELECT c.relname FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = 'reporting_app'");
    expect(owned.rows).toEqual([]);
  });

  it('grants: SELECT, INSERT, UPDATE - and DELETE on nothing', async () => {
    const { rows } = await owner.query<{ table_name: string; privilege_type: string }>(
      "SELECT table_name, privilege_type FROM information_schema.role_table_grants WHERE grantee = 'reporting_app'");
    expect(rows.filter((r) => r.privilege_type === 'DELETE')).toEqual([]);
    expect([...new Set(rows.map((r) => r.privilege_type))].sort()).toEqual(['INSERT', 'SELECT', 'UPDATE']);
  });

  it('RLS direct / tenant variable required: nothing without a gym, only your own with one', async () => {
    expect(await seen(null)).toEqual([]);
    expect(await seen(gymA)).toEqual([gymA]);
  });

  it('RLS write guard: a row for gym B under gym A is refused', async () => {
    await expect(inTenant(app, gymA, () => insertMethod(app, gymB))).rejects.toThrow(/row-level security/);
  });

  it('schema audit: every tenant table forces RLS; the rest are the known untenanted ones', async () => {
    const { rows } = await owner.query<{ relname: string; rls: boolean; forced: boolean }>(
      `SELECT c.relname, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1`);
    expect(rows.filter((r) => r.rls && r.forced).map((r) => r.relname)).toEqual(TENANT_TABLES);
    expect(rows.filter((r) => !r.rls).map((r) => r.relname)).toEqual(UNTENANTED);
  });


  it('the export queue holds identifiers and times only - no report, figure or file', async () => {
    const { rows } = await owner.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'export_jobs' ORDER BY ordinal_position`);
    expect(rows.map((r) => r.column_name)).toEqual(['export_id', 'tenant_id', 'requested_at', 'started_at', 'done_at', 'swept_at']);
  });
});
