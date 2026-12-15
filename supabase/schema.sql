-- Kosh schema. Run in the Supabase SQL editor (or `supabase db push`).
-- The app seeds policy_rules with the built-in trading rules on first read.

create table if not exists policy_rules (
  id          text primary key,
  title       text not null,
  description text not null default '',
  category    text not null check (category in ('money','data','access')),
  enabled     boolean not null default true,
  params      jsonb not null default '{}'::jsonb,
  source      text not null default 'custom' check (source in ('board','company','custom')),  -- board = built-in
  created_at  timestamptz not null default now()
);

-- One row per tool call the agent made.
create table if not exists audit_events (
  id          text primary key,
  task_id     text not null,
  ts          timestamptz not null default now(),
  role        text not null default 'owner',   -- kept from the hackathon build, which had roles
  mode        text not null default 'on',      -- kept from the hackathon build, which could run unchecked
  engine      text not null,                   -- local | agntid
  server      text not null,                   -- alpaca | kosh
  tool        text not null,
  input       jsonb not null default '{}'::jsonb,
  decision    text not null,                   -- allowed | blocked | error
  rule_id     text,
  rule_title  text,
  reason      text,
  output      jsonb,
  approval_id text
);
create index if not exists audit_events_ts on audit_events (ts desc);
create index if not exists audit_events_task on audit_events (task_id);

-- The server uses the service-role key, so RLS can stay on with no public policies.
alter table policy_rules  enable row level security;
alter table audit_events  enable row level security;
