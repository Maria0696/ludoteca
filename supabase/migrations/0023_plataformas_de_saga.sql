-- En qué plataformas salió cada juego de saga que no tienes (PS1, GBA, DS…), según IGDB: el mapa de la saga las enseña.
-- Sin ellas (los guardados antes), la app las pide a IGDB al abrir su saga.
alter table public.saga_extras add column if not exists platforms text[] check (cardinality(platforms) <= 60);
