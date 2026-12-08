-- Server-controlled Pro bypass for review/test accounts (not client-writable).

alter table public.profiles
  add column if not exists pro_override boolean not null default false;

comment on column public.profiles.pro_override is
  'When true, grants Iron Miles Pro without RevenueCat. Set only via service role / admin.';

create or replace function public.profiles_guard_pro_override()
returns trigger
language plpgsql
as $$
begin
  -- Migrations, CLI db query, dashboard SQL, and service role may set pro_override.
  if current_user in ('postgres', 'supabase_admin')
     or coalesce((select auth.jwt() ->> 'role'), '') = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.pro_override := false;
  elsif tg_op = 'UPDATE' and new.pro_override is distinct from old.pro_override then
    new.pro_override := old.pro_override;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_pro_override on public.profiles;

create trigger profiles_guard_pro_override
  before insert or update on public.profiles
  for each row
  execute function public.profiles_guard_pro_override();
