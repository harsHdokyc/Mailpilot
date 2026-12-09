-- From get_advisors after the first deploy.
alter function public.enforce_recipient_cap() set search_path = public;
-- Supabase's own event-trigger helper must not be callable through /rest/v1/rpc
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
