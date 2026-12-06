-- The restricted application role. RLS is unbypassable only when the role is
-- not the owner, not a superuser and holds no BYPASSRLS;
-- tests/isolation/isolation.spec.ts asserts all three.
--
-- No DELETE is granted on any table, ever (008 research R-402; 009 R-510): exports expire,
-- nothing else is ever removed. Constitution VII is a grant
-- here, not a convention.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'reporting_app') THEN
        EXECUTE format('CREATE ROLE reporting_app LOGIN PASSWORD %L', current_setting('virtue.app_password'));
    ELSE
        EXECUTE format('ALTER ROLE reporting_app LOGIN PASSWORD %L', current_setting('virtue.app_password'));
    END IF;
END
$$;

ALTER ROLE reporting_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;

DO $$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO reporting_app', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO reporting_app;

