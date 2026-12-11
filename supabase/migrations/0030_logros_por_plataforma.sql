-- Logros de un juego en varias plataformas (ver docs/superpowers/specs/2026-12-11-logros-varias-plataformas-design.md):
-- un conjunto por juego y plataforma (Steam, PlayStation o a mano). La plataforma se deduce de lo que guarda cada fila.
--
-- Primer paso, que se aplica ANTES de publicar el código nuevo: añade la plataforma y el índice único por juego y
-- plataforma, que es por el que guarda el código nuevo. El `unique` de `game_id` se queda hasta el segundo paso (0031),
-- para que el código que ya está publicado siga guardando como hasta ahora.
alter table public.achievements
  add column if not exists platform text generated always as (
    case when psn_id is not null then 'playstation' when steam_app_id is not null then 'steam' else 'mano' end
  ) stored;

create unique index if not exists achievements_game_platform on public.achievements (game_id, platform);
