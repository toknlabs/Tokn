-- Linked Cursor profiles (backend/src/repo/cursor.ts). Run once against the
-- production project, in the SQL editor or with the Supabase MCP.
--
-- Written to match how the live `tokn` schema was actually set up, which is
-- not quite what `npm run schema:pg` prints: the live tables have row level
-- security on with no policies (only the service role reads them), and no
-- touch_updated_at trigger. The service role's rights come from the schema's
-- default privileges; the grant below states them anyway.

begin;

create table if not exists tokn."cursor_links" (
  "id"           text        primary key,
  "$createdAt"   timestamptz not null default now(),
  "$updatedAt"   timestamptz not null default now(),
  "userId"       text        not null,
  "cursorHandle" text        not null,
  "handleLower"  text        not null,
  "verifiedBy"   text        not null,
  "linkedAt"     timestamptz not null,
  "lastSyncAt"   timestamptz,
  "lastError"    text,
  "days"         bigint      default 0,
  "tokens"       bigint      default 0,
  constraint "cursor_links_verifiedBy_check" check ("verifiedBy" in ('github', 'profile-link')),
  constraint "cursor_links_days_range" check ("days" is null or ("days" >= 0 and "days" <= 100000)),
  constraint "cursor_links_tokens_range" check ("tokens" is null or ("tokens" >= 0 and "tokens" <= 9007199254740991))
);

-- One Cursor profile per account, and one account per Cursor profile.
create unique index if not exists "cursor_links_userId_unique" on tokn."cursor_links" ("userId");
create unique index if not exists "cursor_links_handleLower_unique" on tokn."cursor_links" ("handleLower");

alter table tokn."cursor_links" enable row level security;
grant select, insert, update, delete on tokn."cursor_links" to service_role;

commit;

-- PostgREST caches the schema; without this the new table 404s until it reloads.
notify pgrst, 'reload schema';
