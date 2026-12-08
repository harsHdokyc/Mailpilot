-- extensions (Vault is on by default)
create extension if not exists pgcrypto;
create extension if not exists pgmq;
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  timezone text default 'Asia/Kolkata',
  signature text,
  created_at timestamptz default now()
);

create table gmail_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users on delete cascade,
  gmail_address text not null,
  scopes text[] not null,
  token_secret_id uuid not null,          -- id in vault.secrets; never the token itself
  status text default 'ok' check (status in ('ok','broken')),
  connected_at timestamptz default now()
);

create table templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade, -- null for system templates
  is_system boolean not null default false,
  slug text not null,
  description text not null,
  required_fields text[] not null,
  variant_a jsonb not null,               -- {style, subject, body}
  variant_b jsonb not null,
  rules jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  unique (user_id, slug)
);

create type campaign_status as enum ('draft','ready','sending','paused','done');
create table campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null,
  template_id uuid references templates,
  sender_facts jsonb default '{}'::jsonb,
  status campaign_status default 'draft',
  daily_limit int default 30 check (daily_limit between 1 and 100),
  window_start time default '10:00',
  window_end time default '18:00',
  created_at timestamptz default now()
);

create type recipient_status as enum ('pending','approved','queued','sent','replied','bounced','failed','skipped');
create table recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text not null,
  first_name text, company text, role text, custom_note text,
  variant char(1) check (variant in ('A','B')),
  subject text, body text,
  edited boolean default false,
  status recipient_status default 'pending',
  attempts int default 0,
  send_after timestamptz,
  gmail_thread_id text,
  unique (campaign_id, email)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  recipient_id uuid references recipients on delete cascade,
  direction text check (direction in ('out','in')),
  gmail_message_id text, gmail_thread_id text,
  snippet text,
  created_at timestamptz default now()
);

create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz default now()
);

create table block_list (
  user_id uuid not null references auth.users on delete cascade,
  email text not null,
  reason text,
  primary key (user_id, email)
);

create table send_log (
  user_id uuid not null references auth.users on delete cascade,
  recipient_id uuid references recipients on delete set null,
  sent_at timestamptz default now()
);

-- RLS
alter table profiles enable row level security;
alter table gmail_connections enable row level security;
alter table templates enable row level security;
alter table campaigns enable row level security;
alter table recipients enable row level security;
alter table messages enable row level security;
alter table chat_messages enable row level security;
alter table block_list enable row level security;
alter table send_log enable row level security;

create policy own_profile on profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy own_connection_read on gmail_connections for select using (user_id = auth.uid()); -- address + scopes only; token is in Vault
create policy read_templates on templates for select using (is_system or user_id = auth.uid());
create policy own_templates_write on templates for insert with check (user_id = auth.uid() and not is_system);
create policy own_templates_update on templates for update using (user_id = auth.uid() and not is_system);
create policy own_campaigns on campaigns for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_recipients on recipients for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_messages on messages for select using (user_id = auth.uid());
create policy own_chat on chat_messages for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_blocks on block_list for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_send_log on send_log for select using (user_id = auth.uid());

-- Vault helpers: service role only
create or replace function save_gmail_token(p_user uuid, p_address text, p_scopes text[], p_token text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  select token_secret_id into v_id from gmail_connections where user_id = p_user;
  if v_id is null then
    v_id := vault.create_secret(p_token, 'gmail_' || p_user::text);
  else
    perform vault.update_secret(v_id, p_token);
  end if;
  insert into gmail_connections (user_id, gmail_address, scopes, token_secret_id, status)
  values (p_user, p_address, p_scopes, v_id, 'ok')
  on conflict (user_id) do update set gmail_address = excluded.gmail_address,
    scopes = excluded.scopes, token_secret_id = v_id, status = 'ok';
end $$;

create or replace function get_gmail_token(p_user uuid)
returns text language sql security definer set search_path = public, vault as $$
  select ds.decrypted_secret from vault.decrypted_secrets ds
  join gmail_connections gc on gc.token_secret_id = ds.id
  where gc.user_id = p_user;
$$;

revoke all on function save_gmail_token, get_gmail_token from public, anon, authenticated;
grant execute on function save_gmail_token, get_gmail_token to service_role;

-- queue
select pgmq.create('send_email');

create index on recipients (campaign_id, status);
create index on send_log (user_id, sent_at);
