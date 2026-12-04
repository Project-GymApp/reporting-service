-- The only table: exports staff asked for, and their files while kept
-- (data-model.md, research R-502, R-508, R-510). No business figure is stored.

CREATE TABLE exports (
    id                     uuid         PRIMARY KEY,
    tenant_id              uuid         NOT NULL,
    requested_by_staff_id  uuid         NOT NULL,
    report                 varchar(12)  NOT NULL CHECK (report IN ('PAYMENTS', 'MEMBERSHIPS', 'CLIENTS', 'BRANCHES')),
    format                 varchar(4)   NOT NULL CHECK (format IN ('XLSX', 'PDF')),
    parameters             jsonb        NOT NULL,
    state                  varchar(8)   NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING', 'RUNNING', 'READY', 'FAILED', 'EXPIRED')),
    failure                varchar(30),
    file                   bytea,
    file_name              varchar(120),
    row_count              int,
    requested_at           timestamptz  NOT NULL DEFAULT now(),
    started_at             timestamptz,
    completed_at           timestamptz,
    -- A file exists exactly while the export is ready; a failed one has none (FR-010, FR-011).
    CONSTRAINT exports_file_when_ready CHECK ((state = 'READY') = (file IS NOT NULL)),
    CONSTRAINT exports_failure_when_failed CHECK ((state = 'FAILED') = (failure IS NOT NULL))
);

-- One export running per gym (FR-012).
CREATE UNIQUE INDEX exports_one_running ON exports (tenant_id) WHERE state = 'RUNNING';
CREATE INDEX exports_work ON exports (state, requested_at) WHERE state IN ('PENDING', 'RUNNING');
CREATE INDEX exports_list ON exports (tenant_id, requested_at DESC, id DESC);

ALTER TABLE exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE exports FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON exports
    USING      (tenant_id = NULLIF(current_setting('virtue.tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('virtue.tenant_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE ON exports TO reporting_app;
