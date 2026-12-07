-- ETAPA 2b (parte 1) — Funções para a página pública de check-in
--
-- A página de check-in lia as tabelas "eventos" e "funcionarios" inteiras.
-- Estas funções devolvem só o necessário:
--   buscar_evento_checkin(codigo)      -> 1 evento, pelo código do QR Code
--   buscar_funcionarios_checkin(nome)  -> até 20 funcionários que batem com o nome
--
-- Esta parte só ADICIONA coisas: nada do que funciona hoje deixa de funcionar.
-- A leitura direta das tabelas é fechada na parte 2, depois do app publicado.
--
-- Para desfazer: supabase/rollback/20261207_etapa_2b1_desfazer.sql

create or replace function public.buscar_evento_checkin(p_codigo text)
returns table (
  id uuid,
  titulo text,
  tipo text,
  data date,
  instrutor text,
  codigo text,
  status text,
  hora_inicio time,
  hora_fim time,
  latitude numeric,
  longitude numeric,
  exigir_selfie boolean
)
language sql
stable
security definer
set search_path = ''
as $fn$
  select
    e.id, e.titulo, e.tipo, e.data, e.instrutor, e.codigo, e.status,
    e.hora_inicio, e.hora_fim, e.latitude, e.longitude, e.exigir_selfie
  from public.eventos e
  where e.codigo = trim(p_codigo)
  limit 1;
$fn$;

create or replace function public.buscar_funcionarios_checkin(p_nome text)
returns table (
  id uuid,
  nome text,
  setor text,
  matricula text
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_palavras text[];
begin
  v_palavras := array(
    select w
    from unnest(regexp_split_to_array(trim(coalesce(p_nome, '')), '\s+')) as w
    where w <> ''
  );

  -- Nome vazio ou curto demais: não devolve ninguém
  if coalesce(array_length(v_palavras, 1), 0) = 0
     or length(array_to_string(v_palavras, '')) < 2 then
    return;
  end if;

  return query
    select f.id, f.nome, f.setor, f.matricula
    from public.funcionarios f
    where (
      -- todas as palavras digitadas precisam aparecer no nome
      select bool_and(
        f.nome ilike '%' ||
          replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') ||
          '%'
      )
      from unnest(v_palavras) as w
    )
    order by f.nome
    limit 20;
end;
$fn$;

revoke all on function public.buscar_evento_checkin(text) from public;
revoke all on function public.buscar_funcionarios_checkin(text) from public;
grant execute on function public.buscar_evento_checkin(text) to anon, authenticated;
grant execute on function public.buscar_funcionarios_checkin(text) to anon, authenticated;

-- Funções de gatilho não devem ser chamáveis pela API.
-- (os gatilhos continuam disparando normalmente)
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_user_profile() from public, anon, authenticated;
revoke execute on function public.validar_evento_antes_presenca() from public, anon, authenticated;
