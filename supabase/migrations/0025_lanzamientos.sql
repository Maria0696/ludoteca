-- Deseos que aún no han salido: cuándo sale cada uno (un día, un mes, un trimestre, un año o «pendiente»; ver
-- LAUNCH_PATTERN en src/lib/model.ts). Con IGDB la pone al día la app; sin él, se pone a mano. El día que sale, la tarea
-- de los avisos (0020) lo avisa al móvil una vez: `launch_noticed` lo recuerda, y solo lo tocan las funciones de abajo
-- (la app no lo manda al guardar un deseo, así que no lo pisa).
alter table public.wishlist add column if not exists launch text
  check (launch ~ '^([0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?|-T[1-4])?|pendiente)$');
alter table public.wishlist add column if not exists launch_noticed boolean not null default false;

-- Los deseos con fecha de salida de los que aún no se ha avisado (propios y no de demostración).
create or replace function public.deseos_por_salir(clave text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.clave_de_avisos_valida(clave) then
    raise exception 'clave no válida' using errcode = '28000';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(w)) from public.wishlist w
    where w.owner_id = any (public.ids_de_la_propietaria()) and not w.demo
      and w.launch is not null and not w.launch_noticed
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.deseos_por_salir(text) from public;
grant execute on function public.deseos_por_salir(text) to anon, authenticated;

-- Apunta las fechas al día de IGDB y los deseos ya avisados: [{ "id", "launch", "noticed" }].
create or replace function public.apuntar_lanzamientos(clave text, cambios jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not public.clave_de_avisos_valida(clave) then
    raise exception 'clave no válida' using errcode = '28000';
  end if;
  if jsonb_typeof(cambios) <> 'array' then
    raise exception 'cambios no válidos' using errcode = '22023';
  end if;
  update public.wishlist w
  set launch = c.value ->> 'launch',
      launch_noticed = coalesce((c.value ->> 'noticed')::boolean, w.launch_noticed),
      updated_at = now()
  from jsonb_array_elements(cambios) c
  where w.id = (c.value ->> 'id')::uuid
    and w.owner_id = any (public.ids_de_la_propietaria());
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.apuntar_lanzamientos(text, jsonb) from public;
grant execute on function public.apuntar_lanzamientos(text, jsonb) to anon, authenticated;
