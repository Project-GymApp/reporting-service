-- Where the export worker finds work across gyms (research R-508). Untenanted,
-- identifiers and times only - no report, no figure, no file - so the worker can
-- see every gym's queue without lifting RLS on `exports` (008 R-409's shape).

CREATE TABLE export_jobs (
    export_id     uuid        PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    requested_at  timestamptz NOT NULL DEFAULT now(),
    started_at    timestamptz,
    done_at       timestamptz,
    swept_at      timestamptz
);

CREATE INDEX export_jobs_open ON export_jobs (requested_at) WHERE done_at IS NULL;
CREATE INDEX export_jobs_sweep ON export_jobs (done_at) WHERE done_at IS NOT NULL AND swept_at IS NULL;

GRANT SELECT, INSERT, UPDATE ON export_jobs TO reporting_app;
