create table if not exists public.app_config (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'app_config'
      and policyname = 'app_config_select_public'
  ) then
    create policy "app_config_select_public"
      on public.app_config
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

grant select on table public.app_config to anon, authenticated;

insert into public.app_config (key, value) values
  ('arshmit_profile_url', null),
  ('kevin_profile_url', null)
on conflict (key) do nothing;
