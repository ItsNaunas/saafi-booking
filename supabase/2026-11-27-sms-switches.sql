-- 2026-11-27 Text message switches: one paste. Safe to run twice.
--
-- Texts go through Twilio and cost per message, so SAAFI choose who gets them:
--   * customers.sms_ok / cleaners.sms_ok  - per person, on by default
--   * app_settings 'sms_enabled'          - the master switch, OFF until
--                                           someone turns it on in admin
-- With the master switch off (or this file not yet run) no text is ever sent.

alter table customers add column if not exists sms_ok boolean not null default true;
alter table cleaners  add column if not exists sms_ok boolean not null default true;

create table if not exists app_settings (
  key        text primary key,
  enabled    boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table app_settings enable row level security;  -- service role only

insert into app_settings (key, enabled) values ('sms_enabled', false)
on conflict (key) do nothing;

comment on column customers.sms_ok is 'Gets text messages (reminders, running late, review ask). Admin Customers page.';
comment on column cleaners.sms_ok  is 'Gets text messages (new job, changes, day sheet). Admin Cleaners page.';
