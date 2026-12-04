# Security notes

- **Q2's fields, and no others.** A client appears in a report as identifier, name, status, main branch,
  registration date and active membership - never a document, email, phone, address, birth date or custom
  field. People's C22 sends no more than that, and the report builders copy named fields only, so a
  source that sent more would still not leak it (`tests/integration/reports.spec.ts`).
- **Permissions per figure.** The service tokens this service calls its sources with carry no staff
  permission, so `src/security/permissions.ts` (research R-505) is the only place the rule lives: every
  figure needs the permission that shows the same data at its source - all of them when it combines
  several. A card the session may not see is absent; a report or export without its permissions is `403`;
  a download checks them again with the current session, not the requester's.
- **The gym is the session's.** No request parameter or header selects a gym; every outbound call names
  the session's gym, and nothing else, in `X-Virtue-Tenant-Id`.
- **Files under RLS.** Export files live in `exports`, which forces row-level security per gym; another
  gym's export or file answers exactly as an unknown one (`404`). The worker's queue `export_jobs` is the
  only untenanted table and holds identifiers and times only - no report, figure or file.
- **Forwarding sessions.** Organization's C6 accepts the staff member's session, so this service forwards
  it; every other source gets a C21 service token for its own audience, with only C21's scopes for
  `reporting`.
- **The service key.** `keys/` is ignored by git. The private key never leaves the process: it signs
  60-second assertions only, and is never logged. Auth holds only the public half.
- **Logs** carry identifiers only - never names, amounts or file contents.
