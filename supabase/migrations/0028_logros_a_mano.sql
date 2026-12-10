-- Logros apuntados a mano (juegos que no son de Steam): su fila no tiene número de Steam.
alter table public.achievements alter column steam_app_id drop not null;
