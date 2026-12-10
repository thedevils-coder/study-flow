-- Unify the daily AI generation quota to 20 successful generations per UTC calendar day
-- for every authenticated user. Former Pro subscriptions no longer grant 80 generations.
-- p_plan remains in the function signature so existing Edge Function RPC calls keep working,
-- but the plan argument is ignored.
--
-- This migration does not drop subscription tables, Play Billing functions, or AdMob configuration.
-- Do not apply this to production from this pull request.

create or replace function public.reserve_ai_generation_slot(p_user_id uuid, p_plan text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_limit integer := 20;
  v_day_start timestamptz;
  v_success integer;
  v_reserved integer;
  v_used integer;
  v_id uuid;
begin
  if p_user_id is null then
    raise exception 'user required';
  end if;

  -- p_plan is intentionally unused. Every account shares the same 20/day quota.
  v_day_start := date_trunc('day', timezone('utc', now())) at time zone 'utc';

  perform pg_advisory_xact_lock(87112003, hashtext(p_user_id::text));

  delete from private.ai_generation_reservations
   where user_id = p_user_id
     and expires_at <= now();

  select count(*)::integer
    into v_success
    from public.ai_generations
   where user_id = p_user_id
     and created_at >= v_day_start
     and status = 'success';

  select count(*)::integer
    into v_reserved
    from private.ai_generation_reservations
   where user_id = p_user_id
     and day_start = v_day_start
     and expires_at > now();

  v_used := coalesce(v_success, 0) + coalesce(v_reserved, 0);
  if v_used >= v_limit then
    return jsonb_build_object(
      'allowed', false,
      'id', null,
      'used', v_used,
      'remaining', 0,
      'limit', v_limit
    );
  end if;

  insert into private.ai_generation_reservations (user_id, day_start, expires_at)
  values (p_user_id, v_day_start, now() + interval '10 minutes')
  returning id into v_id;

  return jsonb_build_object(
    'allowed', true,
    'id', v_id,
    'used', v_used + 1,
    'remaining', v_limit - v_used - 1,
    'limit', v_limit
  );
end;
$$;
