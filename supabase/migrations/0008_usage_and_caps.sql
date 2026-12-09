-- Security review of milestone 6: cost counters the user cannot write, and a hard recipient cap.

-- Daily per-campaign usage counters. RLS on, no policies: only the SECURITY DEFINER function below touches it.
create table campaign_usage (
  campaign_id uuid not null references campaigns on delete cascade,
  day date not null default current_date,
  kind text not null check (kind in ('regen', 'personalise', 'chat')),
  count int not null default 0,
  primary key (campaign_id, day, kind)
);
alter table campaign_usage enable row level security;

-- Atomically count one use; returns false (and counts nothing) when the day's limit is reached.
create or replace function bump_usage(p_campaign uuid, p_kind text, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  if p_limit <= 0 then return false; end if;
  if not exists (select 1 from campaigns where id = p_campaign and user_id = auth.uid()) then
    return false;
  end if;
  insert into campaign_usage as u (campaign_id, day, kind, count)
  values (p_campaign, current_date, p_kind, 1)
  on conflict (campaign_id, day, kind) do update set count = u.count + 1 where u.count < p_limit
  returning count into n;
  return n is not null; -- when the where clause fails no row is returned, so n stays null
end;
$$;
revoke all on function bump_usage(uuid, text, int) from public, anon;
grant execute on function bump_usage(uuid, text, int) to authenticated;

-- 500 recipients per campaign, enforced in the database (the UI cap alone is bypassable through RLS inserts).
create or replace function enforce_recipient_cap() returns trigger
language plpgsql
as $$
begin
  if (select count(*) from recipients where campaign_id = new.campaign_id) >= 500 then
    raise exception 'recipient limit reached (500 per campaign)' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger recipients_cap before insert on recipients for each row execute function enforce_recipient_cap();
