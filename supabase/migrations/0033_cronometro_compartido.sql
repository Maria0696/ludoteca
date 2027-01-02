-- Cronómetro sincronizado (ver docs/superpowers/specs/2026-12-23-cronometro-sincronizado-design.md): la partida en
-- marcha, en todos tus dispositivos. Una fila por cuenta: la partida (o null, ya terminada) y la hora de su último
-- cambio, la del dispositivo que lo hizo. Gana el cambio más reciente. Es de paso: no va en la copia automática.

create table if not exists public.play_timer (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  session jsonb,
  updated_at timestamptz not null
);

alter table public.play_timer enable row level security;
drop policy if exists "solo la propietaria" on public.play_timer;
create policy "solo la propietaria" on public.play_timer for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (owner_id = (select auth.uid()) and (select public.is_owner()));
revoke all on public.play_timer from anon, authenticated;
grant select, insert, update, delete on public.play_timer to authenticated;
