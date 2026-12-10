-- Simplified sending flow: the user picks the gap between emails per campaign (default 2 min), and replies are checked every minute
-- (was every 15) so the Tracking tab updates within about a minute.
alter table campaigns add column gap_seconds integer not null default 120 check (gap_seconds between 30 and 3600);

select cron.alter_job((select jobid from cron.job where jobname = 'check-replies'), schedule := '* * * * *');
