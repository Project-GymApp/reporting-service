import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { migrate } from '../src/database/migrate';
import { TEST_APP_PASSWORD, appUrlFrom } from './support/db';

/**
 * Starts PostgreSQL once for the whole run, then migrates. TEST_DB_URL (owner
 * role) skips the container: Testcontainers cannot negotiate with Docker
 * Desktop on Windows (002's isolation-pattern note). Reporting has no broker.
 */
export default async function globalSetup(): Promise<void> {
  const holder = globalThis as { __containers?: Array<{ stop(): Promise<unknown> }> };
  holder.__containers = [];

  if (!process.env.TEST_DB_URL) {
    const pg = await new PostgreSqlContainer('postgres:17-alpine')
      .withDatabase('reporting')
      .withUsername('reporting_owner')
      .withPassword('owner_password')
      .start();
    holder.__containers.push(pg);
    process.env.TEST_DB_URL = pg.getConnectionUri();
  }

  await migrate(process.env.TEST_DB_URL, TEST_APP_PASSWORD);
  // A reused test database keeps earlier runs' exports, whose stand-ins are gone: close their jobs.
  const owner = new Client({ connectionString: process.env.TEST_DB_URL });
  await owner.connect();
  await owner.query(`UPDATE export_jobs SET done_at = now() WHERE done_at IS NULL`);
  await owner.end();
  process.env.TEST_APP_DB_URL = appUrlFrom(process.env.TEST_DB_URL);
}
