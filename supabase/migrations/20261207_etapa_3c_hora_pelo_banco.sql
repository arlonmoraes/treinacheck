-- ETAPA 3c: horário confiável.
--
-- 1) A hora da presença passa a ser a do servidor, não a do celular de
--    quem registra. Vale para qualquer versão do app, inclusive uma antiga
--    que ainda esteja aberta em algum aparelho.
create or replace function public.carimbar_hora_presenca()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.data_hora := now();
  return new;
end;
$$;

revoke execute on function public.carimbar_hora_presenca() from public, anon, authenticated;

drop trigger if exists trg_carimbar_hora_presenca on public.presencas;

create trigger trg_carimbar_hora_presenca
before insert on public.presencas
for each row execute function public.carimbar_hora_presenca();

-- 2) Evento precisa terminar depois de começar. Vale para eventos novos e
--    alterados; os 4 antigos com hora trocada ficam como estão (NOT VALID).
alter table public.eventos
  drop constraint if exists eventos_fim_depois_do_inicio;

alter table public.eventos
  add constraint eventos_fim_depois_do_inicio
  check (hora_fim > hora_inicio) not valid;
