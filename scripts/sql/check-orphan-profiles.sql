-- Pre-migration check: profiles rows without a matching auth.users row would break
-- an `ON DELETE CASCADE` FK from profiles.id -> auth.users.id.
select p.id, p.full_name, p.created_at
from public.profiles p
left join auth.users u on u.id = p.id
where u.id is null;
