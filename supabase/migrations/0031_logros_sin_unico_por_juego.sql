-- Logros de un juego en varias plataformas, segundo paso (ver 0030): se aplica JUSTO DESPUÉS de publicar el código que
-- guarda por juego y plataforma. Quita la regla vieja de un solo conjunto por juego.
alter table public.achievements drop constraint if exists achievements_game_id_key;
