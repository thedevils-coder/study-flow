-- Direct Google Play Billing: store purchase tokens for restore/RTDN mapping.
-- Additive. Do not drop RevenueCat-era rows; there are no paying subscribers to migrate.

alter table public.subscriptions
  add column if not exists purchase_token text,
  add column if not exists order_id text,
  add column if not exists linked_purchase_token text,
  add column if not exists play_state text;

alter table public.subscriptions
  alter column provider set default 'google_play';

create unique index if not exists subscriptions_purchase_token_uidx
  on public.subscriptions (purchase_token)
  where purchase_token is not null and length(btrim(purchase_token)) > 0;

-- Authenticated clients may read subscription status, not Play purchase tokens.
revoke all on table public.subscriptions from anon;
revoke select, insert, update, delete on table public.subscriptions from authenticated;
grant select (
  user_id,
  provider,
  entitlement_id,
  entitlement_ids,
  product_id,
  state,
  expires_at,
  will_renew,
  updated_at
) on table public.subscriptions to authenticated;
grant all on table public.subscriptions to service_role;
