-- Daily Fuel bonus: +25 Iron Miles once per local day when the fuel gauge reaches 4
-- (meal = 1, snack = 0.5, i.e. meals*2 + snacks >= 8 half-units).
--
-- Awarded server-side (clients cannot insert into iron_miles_log). Idempotent per window:
-- no award if a 'fuel_daily' row already exists for the user inside the supplied day window.
-- No clawback if logs are later deleted.

create or replace function public.award_fuel_daily_miles(
  p_day_start timestamptz,
  p_day_end timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  c_bonus constant integer := 25;
  c_target_half_units constant integer := 8; -- 4 meal-equivalents
  v_uid uuid;
  v_meals integer;
  v_snacks integer;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_day_start is null or p_day_end is null or p_day_end <= p_day_start then
    raise exception 'Invalid day window';
  end if;

  -- Local calendar day (allow DST: up to 25h) that must contain "now".
  if p_day_end - p_day_start > interval '25 hours'
     or now() < p_day_start
     or now() > p_day_end then
    raise exception 'Invalid day window';
  end if;

  -- Serialize concurrent claims per user.
  perform pg_advisory_xact_lock(hashtextextended('fuel_daily_miles:' || v_uid::text, 0));

  if exists (
    select 1
    from iron_miles_log
    where user_id = v_uid
      and source_type = 'fuel_daily'
      and created_at >= p_day_start
      and created_at <= p_day_end
  ) then
    return jsonb_build_object('awarded', false, 'miles', 0, 'reason', 'already_awarded');
  end if;

  select
    count(*) filter (where log_type = 'meal'),
    count(*) filter (where log_type <> 'meal')
  into v_meals, v_snacks
  from fuel_logs
  where user_id = v_uid
    and created_at >= p_day_start
    and created_at <= p_day_end;

  if (v_meals * 2 + v_snacks) < c_target_half_units then
    return jsonb_build_object('awarded', false, 'miles', 0, 'reason', 'below_target');
  end if;

  insert into iron_miles_log (user_id, source_type, source_id, miles_amount, note, created_at)
  values (
    v_uid,
    'fuel_daily',
    md5(v_uid::text || ':' || extract(epoch from p_day_start)::text)::uuid,
    c_bonus,
    'Daily fuel gauge reached 4',
    now()
  );

  update profiles
  set lifetime_iron_miles = coalesce(lifetime_iron_miles, 0) + c_bonus
  where id = v_uid;

  return jsonb_build_object('awarded', true, 'miles', c_bonus);
end;
$function$;

revoke all on function public.award_fuel_daily_miles(timestamptz, timestamptz) from public;
grant execute on function public.award_fuel_daily_miles(timestamptz, timestamptz) to authenticated;
