-- «Se retrasa» / «Se adelanta»: cuando IGDB mueve la fecha de salida de un deseo (no cuando solo la concreta), se
-- guarda la de antes y el día del cambio. La app lo dice durante un mes (ver recentShift en src/lib/launch.ts). Lo
-- apuntan la app al poner las fechas al día y la tarea de los avisos (abajo); una fecha puesta a mano lo borra.
alter table public.wishlist add column if not exists launch_before text
  check (launch_before ~ '^([0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?|-T[1-4])?|pendiente)$');
alter table public.wishlist add column if not exists launch_changed_on date;

-- Apunta las fechas al día de IGDB y los deseos ya avisados: [{ "id", "launch", "noticed", "before"?, "changedOn"? }].
-- Con «before», la fecha se ha movido: se guardan la de antes y el día; sin él, se quedan las que hubiera.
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
      launch_before = case when c.value ? 'before' then c.value ->> 'before' else w.launch_before end,
      launch_changed_on = case when c.value ? 'changedOn' then (c.value ->> 'changedOn')::date else w.launch_changed_on end,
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
