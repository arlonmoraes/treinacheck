-- ETAPA 3b: código de evento gerado pelo banco e sem repetição.
--
-- Antes: o navegador lia o último código (ex.: TRE-063) e somava 1. Dois
-- eventos criados quase ao mesmo tempo podiam receber o mesmo número.
-- Agora: o banco define o número na hora de gravar, um de cada vez por
-- prefixo, e um índice único impede qualquer repetição.

-- 1) Corrige a repetição que já existe: dois eventos com TRE-003.
--    O mais recente (EHS, criado em 11/11) passa para TRE-006, que é o
--    número livre mais próximo. Só mexe se o TRE-006 continuar livre.
update public.eventos e
set codigo_evento = 'TRE-006'
where e.id = (
    select id from public.eventos
    where codigo_evento = 'TRE-003'
    order by created_at desc
    limit 1
  )
  and (select count(*) from public.eventos where codigo_evento = 'TRE-003') > 1
  and not exists (select 1 from public.eventos where codigo_evento = 'TRE-006');

-- 2) O banco passa a numerar: usa o prefixo enviado pelo app (DDS, TRE...)
--    e troca o número pelo maior já usado + 1.
create or replace function public.definir_codigo_evento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefixo text;
  v_proximo integer;
begin
  v_prefixo := upper(split_part(coalesce(new.codigo_evento, ''), '-', 1));

  -- Sem um prefixo só de letras, não mexe no que veio
  if v_prefixo !~ '^[A-Z]+$' then
    return new;
  end if;

  -- Um de cada vez por prefixo, até o fim da gravação
  perform pg_advisory_xact_lock(pg_catalog.hashtext('codigo_evento:' || v_prefixo));

  select coalesce(max(substring(e.codigo_evento from '-([0-9]+)$')::integer), 0) + 1
  into v_proximo
  from public.eventos e
  where e.codigo_evento ~ ('^' || v_prefixo || '-[0-9]+$');

  new.codigo_evento := v_prefixo || '-' || lpad(v_proximo::text, 3, '0');

  return new;
end;
$$;

revoke execute on function public.definir_codigo_evento() from public, anon, authenticated;

drop trigger if exists trg_definir_codigo_evento on public.eventos;

create trigger trg_definir_codigo_evento
before insert on public.eventos
for each row execute function public.definir_codigo_evento();

-- 3) Garantia final: o mesmo código não pode existir duas vezes
create unique index if not exists eventos_codigo_evento_unico
  on public.eventos (codigo_evento);
