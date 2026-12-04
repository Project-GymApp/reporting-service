// Jest setup. PostgreSQL is started once, in global-setup.ts, and reached
// through TEST_DB_URL. Reporting has no broker.
jest.setTimeout(120_000);
