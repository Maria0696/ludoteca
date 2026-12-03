-- Precios de Epic Games y Ubisoft en la lista de deseos: ninguna de las dos deja preguntar sus precios, así que se
-- miran en IsThereAnyDeal, que los sigue. Cada deseo de PC guarda su id allí (un mismo id sirve para las dos tiendas).
alter table public.wishlist add column if not exists itad_id uuid;

-- Los avisos de ofertas (0020) vigilan también los deseos enlazados solo con IsThereAnyDeal.
create or replace function public.deseos_vigilados(clave text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owners uuid[];
begin
  if not public.clave_de_avisos_valida(clave) then
    raise exception 'clave no válida' using errcode = '28000';
  end if;
  owners := public.ids_de_la_propietaria();
  return jsonb_build_object(
    'wishes', coalesce((
      select jsonb_agg(to_jsonb(w)) from public.wishlist w
      where w.owner_id = any (owners) and not w.demo and w.target_price is not null
        and (w.eshop_nsuid is not null or w.steam_app_id is not null or w.itad_id is not null)
    ), '[]'::jsonb),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s where s.owner_id = any (owners)
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.deseos_vigilados(text) from public;
grant execute on function public.deseos_vigilados(text) to anon, authenticated;
