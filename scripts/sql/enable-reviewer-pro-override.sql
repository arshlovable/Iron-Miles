-- One-time: grant Pro override to the Google Play reviewer account.
update public.profiles
set pro_override = true
where id = (
  select id from auth.users where lower(email) = lower('arsh24.ag@gmail.com')
);

select p.id, u.email, p.full_name, p.pro_override
from public.profiles p
join auth.users u on u.id = p.id
where lower(u.email) = lower('arsh24.ag@gmail.com');
