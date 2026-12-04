# Operations

## The export worker

Every `EXPORT_POLL_MS` (2 s) it reads open rows of the untenanted `export_jobs` (identifiers and times
only) and claims up to four gyms' oldest exports, each inside its own gym's scope. One export runs per gym
at a time - the partial unique index on `exports (tenant_id) WHERE state = 'RUNNING'` is the guarantee;
the gym's others wait `PENDING`. An export fetches its source pages one after another, never in parallel,
so it cannot crowd out the sales and payments those services serve (FR-012). Research R-508.

Outcomes: `READY` with the file and its row count; `FAILED source-unavailable` when a source does not
answer (no file, nothing partial); `FAILED too-large` past `EXPORT_MAX_ROWS`.

## Stuck exports

A claim older than 10 minutes belonged to a worker that vanished (a crash, a deploy) and is taken again on
the next poll; the half-built file is never kept. **Alarm**: `/health/ready` goes `503` while any export
has been `RUNNING` for more than 10 minutes. Look for `export failed`, `export run failed` or
`export pass failed` in the logs; then:

```sql
SELECT id, tenant_id, report, state, started_at FROM exports
 WHERE state = 'RUNNING' AND started_at < now() - interval '10 minutes';
```

A row that stays there across polls means the worker itself is not running - check the process, not the
row. Never edit `exports` by hand: the worker settles it.

## Retention

Every `RETENTION_SWEEP_MS` (1 hour) a sweep finds exports ready for longer than `EXPORT_RETENTION_DAYS`
(7) and sets `file = NULL, state = EXPIRED` in the gym's scope; the record stays, and its download answers
`410`. The application role has no DELETE (research R-510). Files waiting to expire:

```sql
SELECT count(*), min(done_at) FROM export_jobs WHERE done_at IS NOT NULL AND swept_at IS NULL;
```

## The service key

This service signs its C21 assertions with `REPORTING_SERVICE_KEY_FILE` (kid `REPORTING_SERVICE_KEY_ID`);
Auth holds the public half as `reporting.<kid>.pem`. To rotate: add the new public key to Auth, switch this
service's file and kid, remove the old public key from Auth. With Auth down, a cached token is used until
it expires (5 minutes); after that every figure that needs a source is unavailable and exports fail
`source-unavailable`.

## Dependencies

| Down | Effect |
|---|---|
| People | Active clients and ending soon unavailable; reports show identifiers in place of names (`namesAvailable: false`); the clients report `503` |
| Organization | No timezone, so no period: revenue and new enrollments unavailable, the dashboard's `period` null; reports with a period, and export requests for them, `503`; branch names missing |
| Membership & Billing | Ending soon, revenue and new enrollments unavailable; payments, memberships and branches reports `503` |
| Audit | Recent activity unavailable; nothing else |
| Auth | Same as all of the above once cached tokens expire; incoming sessions still verified (cached JWKS) |
| Own database | Dashboard and reports still answer; exports answer `500`; readiness `503` |
