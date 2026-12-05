-- Direct Google Play Billing: store purchase tokens for restore/RTDN mapping.
-- Additive. Do not drop previous-provider rows; there are no paying subscribers to migrate.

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

-- Authenticated clients may read subscription status, not Play purchase tokens,
-- and must not insert/update/delete subscription rows.
drop policy if exists "insert own subscription" on public.subscriptions;
drop policy if exists "update own subscription" on public.subscriptions;
drop policy if exists "delete own subscription" on public.subscriptions;
drop policy if exists "manage own subscription" on public.subscriptions;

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

create or replace function public.play_state_rank(p_state text)
returns integer
language sql
immutable
as $$
  select case p_state
    when 'refunded' then 50
    when 'expired' then 40
    when 'failed' then 30
    when 'cancelled' then 20
    when 'ending' then 15
    when 'active' then 10
    when 'pending' then 5
    else 0
  end;
$$;

create or replace function public.upsert_play_subscription(p_row jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := (p_row->>'user_id')::uuid;
  v_token text := btrim(coalesce(p_row->>'purchase_token', ''));
  v_linked text := nullif(btrim(coalesce(p_row->>'linked_purchase_token', '')), '');
  incoming_expiry timestamptz := nullif(p_row->>'expires_at', '')::timestamptz;
  incoming_state text := coalesce(p_row->>'state', 'none');
  existing public.subscriptions%rowtype;
  token_owner uuid;
  linked_owner uuid;
begin
  if v_user is null or v_token = '' then
    raise exception 'invalid_row';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user::text));

  select user_id into token_owner
  from public.subscriptions
  where purchase_token = v_token
  for update;
  if token_owner is not null and token_owner <> v_user then
    raise exception 'token_in_use';
  end if;

  if v_linked is not null then
    select user_id into linked_owner
    from public.subscriptions
    where purchase_token = v_linked
    for update;
    if linked_owner is not null and linked_owner <> v_user then
      raise exception 'linked_token_in_use';
    end if;
  end if;

  select * into existing
  from public.subscriptions
  where user_id = v_user
  for update;

  if existing.user_id is not null then
    if existing.linked_purchase_token is not null
       and existing.linked_purchase_token = v_token
       and existing.purchase_token is distinct from v_token then
      return false;
    end if;

    if not (
      v_linked is not null and v_linked = existing.purchase_token
    ) then
      if incoming_expiry is not null and existing.expires_at is not null then
        if incoming_expiry > existing.expires_at then
          if incoming_state = 'pending' then
            return false;
          end if;
        elsif incoming_expiry < existing.expires_at then
          return false;
        elsif public.play_state_rank(incoming_state) < public.play_state_rank(existing.state) then
          return false;
        end if;
      elsif public.play_state_rank(incoming_state) < public.play_state_rank(existing.state) then
        return false;
      end if;
    end if;
  end if;

  insert into public.subscriptions (
    user_id,
    provider,
    entitlement_id,
    entitlement_ids,
    product_id,
    state,
    expires_at,
    will_renew,
    purchase_token,
    order_id,
    linked_purchase_token,
    play_state,
    updated_at
  ) values (
    v_user,
    coalesce(nullif(p_row->>'provider', ''), 'google_play'),
    p_row->>'entitlement_id',
    coalesce(
      array(select jsonb_array_elements_text(coalesce(p_row->'entitlement_ids', '[]'::jsonb))),
      '{}'::text[]
    ),
    p_row->>'product_id',
    incoming_state,
    incoming_expiry,
    coalesce((p_row->>'will_renew')::boolean, false),
    v_token,
    nullif(p_row->>'order_id', ''),
    v_linked,
    nullif(p_row->>'play_state', ''),
    coalesce(nullif(p_row->>'updated_at', '')::timestamptz, now())
  )
  on conflict (user_id) do update set
    provider = excluded.provider,
    entitlement_id = excluded.entitlement_id,
    entitlement_ids = excluded.entitlement_ids,
    product_id = excluded.product_id,
    state = excluded.state,
    expires_at = excluded.expires_at,
    will_renew = excluded.will_renew,
    purchase_token = excluded.purchase_token,
    order_id = excluded.order_id,
    linked_purchase_token = excluded.linked_purchase_token,
    play_state = excluded.play_state,
    updated_at = excluded.updated_at;

  return true;
end;
$$;

revoke all on function public.play_state_rank(text) from public, anon, authenticated;
revoke all on function public.upsert_play_subscription(jsonb) from public, anon, authenticated;
grant execute on function public.play_state_rank(text) to service_role;
grant execute on function public.upsert_play_subscription(jsonb) to service_role;
