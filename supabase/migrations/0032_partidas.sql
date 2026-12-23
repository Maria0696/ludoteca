-- Historial de partidas (ver docs/superpowers/specs/2026-12-23-historial-de-partidas-design.md): cada partida
-- cronometrada que se suma a las horas con «Game over» queda guardada, con su juego, cuándo empezó y los minutos.
-- Es un registro aparte: borrar una no resta horas al juego. Si se borra el juego, se van sus partidas.

create table if not exists public.play_sessions (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  started_at timestamptz not null,
  minutes integer not null check (minutes between 1 and 1440),
  created_at timestamptz not null default now()
);
create index if not exists play_sessions_owner_idx on public.play_sessions (owner_id);
create index if not exists play_sessions_game_idx on public.play_sessions (game_id);

alter table public.play_sessions enable row level security;
drop policy if exists "solo la propietaria" on public.play_sessions;
create policy "solo la propietaria" on public.play_sessions for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (owner_id = (select auth.uid()) and (select public.is_owner()));
revoke all on public.play_sessions from anon, authenticated;
grant select, insert, update, delete on public.play_sessions to authenticated;

-- La copia automática (0018, 0021) trae también las partidas.
create or replace function public.copia_de_seguridad(clave text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owners uuid[];
begin
  if not public.clave_de_copia_valida(clave) then
    raise exception 'clave no válida' using errcode = '28000';
  end if;
  select coalesce(array_agg(u.id), '{}') into owners
  from auth.users u
  join public.app_owner o on lower(u.email) = lower(o.email);
  return jsonb_build_object(
    'games', coalesce((select jsonb_agg(to_jsonb(t)) from public.games t where t.owner_id = any (owners)), '[]'::jsonb),
    'copies', coalesce((select jsonb_agg(to_jsonb(t)) from public.copies t where t.owner_id = any (owners)), '[]'::jsonb),
    'wishlist', coalesce((select jsonb_agg(to_jsonb(t)) from public.wishlist t where t.owner_id = any (owners)), '[]'::jsonb),
    'saga_extras', coalesce((select jsonb_agg(to_jsonb(t)) from public.saga_extras t where t.owner_id = any (owners)), '[]'::jsonb),
    'year_wraps', coalesce((select jsonb_agg(to_jsonb(t)) from public.year_wraps t where t.owner_id = any (owners)), '[]'::jsonb),
    'achievements', coalesce((select jsonb_agg(to_jsonb(t)) from public.achievements t where t.owner_id = any (owners)), '[]'::jsonb),
    'user_settings', coalesce((select jsonb_agg(to_jsonb(t)) from public.user_settings t where t.owner_id = any (owners)), '[]'::jsonb),
    'play_sessions', coalesce((select jsonb_agg(to_jsonb(t)) from public.play_sessions t where t.owner_id = any (owners)), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.copia_de_seguridad(text) from public;
grant execute on function public.copia_de_seguridad(text) to anon, authenticated;
