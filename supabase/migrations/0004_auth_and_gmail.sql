-- M3: a profiles row for every user. M4: disconnect helper.

create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (id) do nothing;
  return new;
end $$;

revoke all on function handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users; -- idempotent: this migration was first applied by hand
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- users that signed up before the trigger existed
insert into public.profiles (id, full_name)
select id, coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name') from auth.users
on conflict (id) do nothing;

-- deletes the Vault secret and the connection row (token is revoked at Google by the app first)
create or replace function delete_gmail_connection(p_user uuid)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  select token_secret_id into v_id from gmail_connections where user_id = p_user;
  delete from gmail_connections where user_id = p_user;
  if v_id is not null then
    delete from vault.secrets where id = v_id;
  end if;
end $$;

revoke all on function delete_gmail_connection(uuid) from public, anon, authenticated;
grant execute on function delete_gmail_connection(uuid) to service_role;
