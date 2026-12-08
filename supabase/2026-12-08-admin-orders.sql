-- Run in Supabase → SQL Editor (2026-12-08). Safe to run again.
-- 1. Orders entered by staff from DMs (see "Orders taken by staff" in schema.sql).
alter table orders add column if not exists source text not null default 'website'
  check (source in ('website', 'admin'));
alter table orders add column if not exists contact_channel text
  check (contact_channel in ('whatsapp', 'email'));
alter table orders add column if not exists created_by uuid references users(id) on delete set null;
create index if not exists orders_source_idx on orders (source);
-- How a staff order was paid (shown on the receipt): bank transfer, cash, POS…
alter table orders add column if not exists payment_method text;
alter table orders add column if not exists payment_reference text;
-- Account the invoice asks the customer to pay into, frozen at the time:
-- {"bank":"Moniepoint MFB","accountNumber":"3010383586","accountName":"Dripping Honey Treats"}
alter table orders add column if not exists pay_to jsonb;

-- 2. New business WhatsApp number (0815 464 3603). The number saved in
--    settings overrides the one in the code, so it must change here too.
update settings set whatsapp_number = '2348154643603', updated_at = now() where id = 1;

-- 3. Marketing consent (from schema.sql, never applied to this database).
--    Needed to save new customers from the admin "New order" page, and by
--    "New on the menu" emails and their unsubscribe link.
alter table users add column if not exists marketing_opt_in boolean not null default true;
