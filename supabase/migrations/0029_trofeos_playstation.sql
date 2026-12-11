-- Trofeos de PlayStation: el juego enlazado ("NPWR…:trophy2"). Sus filas no tienen número de Steam.
alter table public.achievements add column if not exists psn_id text;
