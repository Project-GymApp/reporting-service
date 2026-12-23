# Virtue Reporting Service

The gym's dashboard, its basic reports and their export to Excel and PDF. Nothing here is a business
figure of its own: every number is composed on request from People, Organization, Membership & Billing
and Audit. A figure a source cannot give is shown as unavailable, never as zero.

Specification: `specs/009-reporting-service` in the Virtue SaaS repository (`spec.md`, `plan.md`,
`research.md` R-501-R-510, `data-model.md`, `contracts/`, `quickstart.md`).

## Architecture

NestJS 11 on Node 24 · PostgreSQL through `pg` (no ORM), for exports only · `jose` · `exceljs`, `pdfkit` ·
`@nestjs/config`, `class-validator`, `@nestjs/terminus`, `prom-client`. No broker.

| Port | Surface |
|---|---|
| `8088` | `/api/v1` - dashboard, four reports, exports (staff sessions; permissions per figure, R-505) |
| `8188` | `/health/live`, `/health/ready` (own database; no export `RUNNING` for more than 10 minutes), `/metrics` |

```text
src/
  dashboard/   GET /dashboard - five cards, each composed on its own with its own timeout
  reports/     payments, memberships, clients, branches - one row set each, shared by screen and export
  exports/     request, list, state, download; the background worker; Excel and PDF rendering; retention;
               the Export and ExportJob entities
  clients/     one client per source over HttpService (C3, C6, C15-C17, C22-C26), answers read through
               DTOs; this service's own C21 tokens
  periods/     from/to dates in the gym's timezone
  common/      session guard, the permission-per-figure table, errors, validation
  security/    Auth's key set
  database/    TenantTransaction (run/system), the TypeORM data source, migrations
  health/  observability/  config/
migrations/    001 roles · 002 exports · 003 export_jobs (the worker's untenanted queue)
openapi/       reporting.yaml - the staff API, checked against the routes by tests/contract
```

## What this service must never have

1. **A business figure stored.** The only tables are `exports` (a request, its state, its file) and
   `export_jobs` (identifiers and times). Everything else is read on request.
2. **A zero for an unavailable figure.** A source down or slow makes its cards `available: false` with
   no value; the other cards still answer (SC-001, SC-007).
3. **A partial export.** A source failing mid-export fails it `source-unavailable` with no file.
4. **A contact or identity field in a report** (Clarification Q2) - even if a source sends one.
5. **A staff member invented for an online payment.** It was received by nobody at the desk (017): the report
   and its files leave `staffName` empty.
6. **A DELETE** - in a grant, a statement or a route. An expired file is `file = NULL, state = EXPIRED`.
7. **A source call inside a transaction.** `tests/architecture/`.

## Reasons the code does not show

The code carries no comments (constitution, Principle X). What a change here could break without noticing:

- **Service tokens fail closed.** One token is cached per audience and renewed a minute early; concurrent callers share one request. With Auth down the cached token is used until it expires, then outbound calls answer `503`.
- **Logs keep an allowlist of fields.** Anything not on the list is dropped, and the logger is given identifiers, never an event. A failed health check or a wrong setting is reported without its value: a driver error can name hosts and roles.
- **The partial unique index on running exports is what allows one per gym.** Picking work takes no row lock; the claim is the guard. A claim older than 10 minutes belonged to a worker that vanished.
- **An export's period is resolved when it is requested,** because it may run after the session has expired. The download checks permissions again.
- **Local time is converted in two passes** (`src/periods/duration.ts`): the offset at the first guess may differ from the one at the wall time.

## Local development

```bash
pnpm install
docker compose up -d          # PostgreSQL on 5439
cp .env.example .env          # and put this service's private key at keys/reporting.pem
pnpm migrate
pnpm start:dev
```

With the other services: Virtue SaaS `platform/README.md`, which also generates the key pair and gives
Auth its public half. `activity.read` comes from Auth's migration 009; the C21 grants from Auth's
`grants.ts`; C22 from People, C23 from Organization, C16 amended and C24-C26 from Membership & Billing.

### Tests

```bash
docker compose up -d postgres
TEST_DB_URL=postgres://reporting_owner:owner_password@127.0.0.1:5439/reporting pnpm test
```

Without `TEST_DB_URL` Testcontainers starts PostgreSQL itself. Auth, People, Organization, Billing and
Audit are local stand-ins (`tests/support/`), each able to fail or slow down per gym.

## Bounds

| Bound | Value |
|---|---|
| Dashboard | under 3 s; each card waits at most `CARD_TIMEOUT_MS` (2.5 s) for its source |
| Report on screen, export page | `REPORT_TIMEOUT_MS` (10 s) per source call, no retry |
| Export | 10,000 rows within 2 minutes; at most `EXPORT_MAX_ROWS` (50,000), else `too-large` |
| Exports at once | one per gym, up to four gyms; each export's source pages one after another (FR-012) |
| Export file | kept `EXPORT_RETENTION_DAYS` (7) after it is ready |
| Service token | 5 minutes, renewed a minute early, cached per audience |

Operations: [`docs/operations.md`](docs/operations.md). Security notes: [`SECURITY.md`](SECURITY.md).
