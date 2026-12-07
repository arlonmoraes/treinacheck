-- DESFAZ a etapa 3b: o app volta a calcular o código sozinho.

drop index if exists public.eventos_codigo_evento_unico;
drop trigger if exists trg_definir_codigo_evento on public.eventos;
drop function if exists public.definir_codigo_evento();

-- Devolve o código antigo ao evento renumerado (EHS, criado em 11/11/2026)
update public.eventos
set codigo_evento = 'TRE-003'
where codigo_evento = 'TRE-006'
  and created_at >= '2026-11-11 00:00:00-03'
  and created_at <  '2026-11-12 00:00:00-03';
