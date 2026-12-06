-- Las tiendas que no quieres ver en un deseo (en ese juego y plataforma): ni salen en su tira ni se apuntan sus precios.
-- Sin ninguna, vacía o null (la app guarda null cuando no hay).
alter table public.wishlist add column if not exists hidden_stores text[] default '{}' check (cardinality(hidden_stores) <= 30);
