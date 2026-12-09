-- pgTAP: user A must not see user B's rows. NOT RUN YET (needs a Supabase branch/db with pgTAP).
begin;
select plan(8);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.dev');  -- trigger creates their profiles

insert into campaigns (id, user_id, name) values
  ('cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'B campaign');
insert into recipients (campaign_id, user_id, email) values
  ('cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'x@y.dev');
insert into chat_messages (campaign_id, user_id, role, content) values
  ('cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'user', 'hi');
insert into block_list (user_id, email) values ('bbbbbbbb-0000-0000-0000-000000000002', 'z@y.dev');
insert into gmail_connections (user_id, gmail_address, scopes, token_secret_id) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@gmail.com', '{}', gen_random_uuid());
insert into templates (user_id, slug, description, required_fields, variant_a, variant_b) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b_tpl', 'd', '{}', '{}', '{}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select is_empty($$select 1 from profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A cannot read B profile');
select is_empty($$select 1 from campaigns where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A cannot read B campaigns');
select is_empty($$select 1 from recipients where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A cannot read B recipients');
select is_empty($$select 1 from chat_messages where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A cannot read B chat');
select is_empty($$select 1 from block_list where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A cannot read B block list');
select is_empty($$select 1 from gmail_connections where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A cannot read B gmail connection');
select is_empty($$select 1 from templates where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A cannot read B custom templates');
select throws_ok($$select get_gmail_token('bbbbbbbb-0000-0000-0000-000000000002')$$, '42501', null, 'authenticated cannot call get_gmail_token');

select * from finish();
rollback;
