-- CHECK-IN PELO BANCO — parte 2 de 2 (fecha o acesso antigo)
--
-- IMPORTANTE: aplicar só DEPOIS de publicar o código que usa
-- registrar_presenca_checkin e buscar_funcionarios_checkin_evento
-- (parte 1). Antes disso, o check-in público do app antigo pararia.
--
-- O que muda:
--   1) quem não está logado não grava mais direto na tabela de presenças;
--      o check-in público passa só pela função registrar_presenca_checkin.
--      Quem está logado (scanner de crachá na tela do evento) continua
--      gravando como antes.
--   2) a busca antiga de funcionários (que devolvia a matrícula para
--      qualquer pessoa) é apagada.
--   3) o envio de selfie sem login só é aceito na pasta de um evento
--      aberto agora (antes dava para enviar imagem para qualquer pasta).
--
-- Para desfazer: supabase/rollback/20261210_checkin_pelo_banco_2_desfazer.sql

-- 1) Presenças: INSERT direto só para quem está logado
drop policy if exists presencas_registrar on public.presencas;

create policy presencas_registrar_logados
  on public.presencas
  for insert
  to authenticated
  with check (true);

-- 2) Busca antiga de funcionários
drop function if exists public.buscar_funcionarios_checkin(text);

-- 3) Selfies: envio só na pasta de um evento aberto agora
create or replace function public.selfie_pasta_de_evento_aberto(p_nome text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pasta text := split_part(coalesce(p_nome, ''), '/', 1);
  v_codigo text;
begin
  select e.codigo into v_codigo
  from public.eventos e
  where e.id::text = v_pasta;

  if v_codigo is null then
    return false;
  end if;

  return (public.checkin_evento_aberto(v_codigo)).id is not null;
end;
$$;

revoke all on function public.selfie_pasta_de_evento_aberto(text) from public;
grant execute on function public.selfie_pasta_de_evento_aberto(text) to anon, authenticated;

drop policy if exists "Permitir upload público wpqb63_0" on storage.objects;

create policy selfies_envio_evento_aberto
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'selfies'
    and public.selfie_pasta_de_evento_aberto(name)
  );
