-- Required before/after photos (Dulla, 21 Dec 2026): cleaners must add a
-- before photo after Start and an after photo before Finish, unless the
-- office switches it off for that one job (customer refused, key-safe only…).
-- Paste into SAAFI's Supabase SQL editor BEFORE deploying the code that reads it.
alter table bookings add column if not exists photos_not_needed boolean not null default false;
