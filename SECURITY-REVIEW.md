# Email Security Refactor Review

**Review date:** 2026-12-14  
**Scope:** Read-only review of the email security refactor and current working tree. No migrations, SQL, Edge Functions, or production settings were executed or changed during the audit.

## Finding

| Severity | File and lines | Finding | Recommended correction |
|---|---|---|---|
| Medium | `supabase/functions/send-notification-email/index.ts:119-121,174-202` | The endpoint accepts browser-supplied HTML and sends it unchanged. An instructor with a matching email permission can address any user in the same school; recipient authorization checks school membership, not the instructor's assigned classes or a corresponding result/attendance/payment record. This can enable cross-class disclosure and branded phishing. | Render email content server-side from validated event identifiers and authorized database records. Derive recipients from the event's permitted class/scope; do not accept arbitrary HTML from browser callers. |

## Verified controls

- `supabase/functions/send-email/index.ts:20-24` requires the configured `EMAIL_INVOKE_SECRET`; absent or mismatched values are rejected. A Bearer prefix alone is not accepted.
- `supabase/functions/send-notification-email/index.ts:78-96,162-193` validates the caller with Supabase Auth, checks roles/permissions, separates Super Admin platform operations, and restricts recipients through the service-role-only authorization RPC.
- Public request notifications load saved records and verify the submitted email. Their delivery records use fixed request/delivery keys, atomic claims, claim tokens, and a 23-hour retry window.
- Request and registration templates escape dynamic user values. Subjects reject CR/LF, recipients are validated and bounded, and generated browser email buttons restrict URL protocols.
- The new SQL functions use `SECURITY DEFINER`, empty `search_path`, and revoke execution from `PUBLIC`, `anon`, and `authenticated`; the delivery table is RLS-enabled and granted only to `service_role`.

## Validation and limitations

- `git diff --check`: passed.
- `npx tsc --noEmit -p tsconfig.app.json`: failed because `escapeEmailHtml` is nested inside `isNotificationEnabled` at `src/lib/email.ts:73-81` but referenced outside that function (for example, `src/lib/email.ts:88-89`).
- `npm run build` was not run for this final audit. No Edge Function type/runtime tests, integration tests, SQL execution, migration application, or hosted configuration checks were performed.
- Migration ownership and deployment state could not be verified. Deployment requires `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `EMAIL_INVOKE_SECRET`, and `RESEND_API_KEY`; their hosted values/settings were not inspected.
- Distinct public submissions have no verified server-side rate limit. The durable delivery claims prevent replay of the same request, not floods made from distinct submissions.

## Working-tree summary at audit time

- Seven modified tracked files; no staged changes.
- Tracked diff: 344 insertions and 537 deletions.
- Seven untracked refactor source/migration files.
- Other untracked items: two Dec. 13 migrations, nine Supabase CLI metadata files under `supabase/.temp/`, and one generated Vite timestamp file. Their provenance was not established.
- No files were modified by the audit.
