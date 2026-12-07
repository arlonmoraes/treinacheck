-- ETAPA 2d (parte 1): função para descobrir o último código de evento.
--
-- Ao criar um evento, o app procura o último código do mesmo tipo em TODOS
-- os eventos (ex.: DDS-139) para gerar o próximo. Quando a leitura de
-- eventos passar a ser limitada por setor (parte 2), essa procura deixaria
-- de enxergar os eventos dos outros setores e repetiria códigos.
-- Esta função faz a procura no sistema inteiro e devolve só o código.
--
-- Só acrescenta; não muda nenhuma regra existente.

create or replace function public.ultimo_codigo_evento(p_tipo text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select e.codigo_evento
  from public.eventos e
  where e.tipo = p_tipo
  order by e.created_at desc
  limit 1
$$;

revoke execute on function public.ultimo_codigo_evento(text) from public, anon;
grant execute on function public.ultimo_codigo_evento(text) to authenticated;
