create or replace function enqueue_send(p_recipient uuid, p_delay int)
returns bigint language sql security definer set search_path = public, pgmq as $$
  select pgmq.send('send_email', jsonb_build_object('recipient_id', p_recipient), p_delay);
$$;

create or replace function read_send_batch(p_qty int default 20)
returns setof pgmq.message_record language sql security definer set search_path = public, pgmq as $$
  select * from pgmq.read('send_email', 120, p_qty);
$$;

revoke all on function enqueue_send, read_send_batch from public, anon, authenticated;
grant execute on function enqueue_send, read_send_batch to service_role;

create view campaign_stats with (security_invoker = true) as
select campaign_id, variant,
  count(*) filter (where status in ('sent','replied','bounced')) as sent,
  count(*) filter (where status = 'replied') as replied,
  count(*) filter (where status = 'bounced') as bounced
from recipients group by campaign_id, variant;
