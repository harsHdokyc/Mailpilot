-- A sender run that dies after claiming a row leaves it 'sending' forever. Record when it was claimed and recover old claims.
alter table recipients add column if not exists claimed_at timestamptz;

-- Called by the sender at the start of each run (service role only).
-- Claims older than 30 min: already in send_log -> mark sent; otherwise nothing went out (the usual crash is before the Gmail call) -> queue again.
-- shortcut: a crash between the Gmail call and the send_log insert would re-send once; that window is a few milliseconds.
create or replace function recover_stuck_sends() returns int
language plpgsql
security definer
set search_path = public, pgmq
as $$
declare n int := 0; r record;
begin
  update recipients x set status = 'sent', claimed_at = null
   where x.status = 'sending' and (x.claimed_at is null or x.claimed_at < now() - interval '30 minutes')
     and exists (select 1 from send_log s where s.recipient_id = x.id);
  for r in
    update recipients set status = 'queued', claimed_at = null
     where status = 'sending' and (claimed_at is null or claimed_at < now() - interval '30 minutes')
    returning id
  loop
    perform pgmq.send('send_email', jsonb_build_object('recipient_id', r.id), 0);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function recover_stuck_sends() from public, anon, authenticated;
grant execute on function recover_stuck_sends() to service_role;
