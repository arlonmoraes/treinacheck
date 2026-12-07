-- DESFAZ a etapa 2d (parte 1).
-- Atenção: só rode depois de reverter o commit do código que usa a função,
-- senão a criação de eventos para de funcionar.

drop function if exists public.ultimo_codigo_evento(text);
