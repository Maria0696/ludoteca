-- En qué plataformas salió cada juego tuyo, según IGDB: el mapa de su saga enseña, junto a las de tus copias, en las
-- que no lo tienes. Sin ellas (los guardados antes), la app las pide a IGDB al abrir su saga.
alter table public.games add column if not exists platforms text[] check (cardinality(platforms) <= 60);
