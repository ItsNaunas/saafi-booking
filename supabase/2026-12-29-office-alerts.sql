-- 2026-12-29 Office job alerts: one paste. Safe to run twice.
-- Paste into SAAFI's Supabase SQL editor BEFORE deploying the code that reads it.
--
-- A text (later WhatsApp) to the office when a cleaner starts, finishes, can't
-- get in, undoes a finish, or hasn't started 15 minutes after the booked time.
-- OFF until a number is saved on the admin Cleaners page.

alter table app_settings add column if not exists value text;

insert into app_settings (key, enabled) values ('office_alerts', false)
on conflict (key) do nothing;

-- Which slot ("2026-12-30 10:00") the late alert already went out for. Holding
-- the slot, not a yes/no, means moving a job re-arms its alert by itself.
alter table bookings add column if not exists late_alert_for text;

-- The "hasn't started" check, every 5 minutes. Replace <TOKEN> with the value
-- Naunas sends privately (it can only trigger this check).
-- To stop it:  select cron.unschedule('saafi-late-starts');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'saafi-late-starts';

select cron.schedule(
  'saafi-late-starts',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://saaficleaningservice.com/api/notify/late-starts',
    headers := jsonb_build_object('Authorization', 'Bearer <TOKEN>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
