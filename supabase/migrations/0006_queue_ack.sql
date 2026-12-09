-- ack/archive helpers for the sender Edge Function (service role only), mirrors 0003
create or replace function ack_send(p_msg_id bigint)
returns boolean language sql security definer set search_path = public, pgmq as $$
  select pgmq.delete('send_email', p_msg_id);
$$;

create or replace function archive_send(p_msg_id bigint)
returns boolean language sql security definer set search_path = public, pgmq as $$
  select pgmq.archive('send_email', p_msg_id);
$$;

revoke all on function ack_send, archive_send from public, anon, authenticated;
grant execute on function ack_send, archive_send to service_role;
