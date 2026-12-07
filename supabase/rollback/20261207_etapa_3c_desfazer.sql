-- DESFAZ a etapa 3c.
-- Atenção: o app publicado depois da 3c não envia mais a hora; sem o
-- carimbo, a coluna usa o valor padrão now(), então continua funcionando.

drop trigger if exists trg_carimbar_hora_presenca on public.presencas;
drop function if exists public.carimbar_hora_presenca();

alter table public.eventos
  drop constraint if exists eventos_fim_depois_do_inicio;
