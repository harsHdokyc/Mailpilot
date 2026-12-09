-- 'sending' = claimed by one sender run (prevents double sends when cron runs overlap)
alter type recipient_status add value if not exists 'sending' before 'sent';
