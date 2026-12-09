-- CHECK-IN PELO BANCO — parte 1 de 2 (só cria coisas novas)
--
-- Problema: a página pública de check-in conferia o local, a selfie e o
-- horário só no celular. O banco aceitava INSERT direto de qualquer pessoa
-- sem login, então dava para registrar presença sem estar no local e sem
-- foto chamando a API direto. Além disso, a busca de funcionários devolvia
-- nome, setor e MATRÍCULA para qualquer pessoa sem login que digitasse 2
-- letras (dava para copiar o cadastro inteiro).
--
-- Esta parte cria:
--   1) checkin_evento_aberto(codigo): função interna que devolve o evento
--      se ele estiver ABERTO e dentro do horário (horário de Brasília).
--   2) buscar_funcionarios_checkin_evento(codigo, nome): só responde com o
--      código (UUID do QR) de um evento aberto agora, exige 3+ letras e não
--      devolve matrícula.
--   3) registrar_presenca_checkin(...): registra a presença conferindo no
--      banco: evento aberto e no horário, distância até o local (150 m, com
--      folga de até 100 m pela precisão do GPS), selfie obrigatória (o
--      arquivo precisa existir na pasta do evento) e pega nome e matrícula
--      do cadastro quando a pessoa escolheu um funcionário.
--
-- Não muda nada do que existe: o app publicado continua funcionando.
-- Ordem: aplicar esta parte -> publicar o código novo -> aplicar a parte 2
-- (20261210_checkin_pelo_banco_2.sql), que fecha o acesso antigo.
--
-- Limite conhecido: a localização vem do celular. Quem falsificar o GPS
-- do aparelho de propósito ainda passa; isto fecha o caminho fácil
-- (chamar a API direto, sem localização nem foto).
--
-- Para desfazer: supabase/rollback/20261210_checkin_pelo_banco_1_desfazer.sql

-- 1) Evento aberto agora (uso interno)
create or replace function public.checkin_evento_aberto(p_codigo text)
returns public.eventos
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_evento public.eventos;
  v_agora timestamp := now() at time zone 'America/Sao_Paulo';
begin
  select e.* into v_evento
  from public.eventos e
  where e.codigo = trim(coalesce(p_codigo, ''))
  limit 1;

  if not found then
    return null;
  end if;

  if upper(trim(coalesce(v_evento.status, ''))) <> 'ABERTO'
     or v_evento.data is null
     or v_evento.hora_inicio is null
     or v_evento.hora_fim is null
     or v_agora < (v_evento.data + v_evento.hora_inicio)
     or v_agora > (v_evento.data + v_evento.hora_fim) then
    return null;
  end if;

  return v_evento;
end;
$$;

revoke all on function public.checkin_evento_aberto(text) from public, anon, authenticated;

-- 2) Busca de funcionários para o check-in (sem matrícula)
create or replace function public.buscar_funcionarios_checkin_evento(
  p_codigo text,
  p_nome text
)
returns table (id uuid, nome text, setor text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_evento public.eventos;
  v_palavras text[];
begin
  v_evento := public.checkin_evento_aberto(p_codigo);

  -- Sem evento aberto agora, não responde nada
  if v_evento.id is null then
    return;
  end if;

  v_palavras := array(
    select w
    from unnest(regexp_split_to_array(trim(coalesce(p_nome, '')), '\s+')) as w
    where w <> ''
  );

  if coalesce(array_length(v_palavras, 1), 0) = 0
     or length(array_to_string(v_palavras, '')) < 3 then
    return;
  end if;

  return query
    select f.id, f.nome, f.setor
    from public.funcionarios f
    where (
      select bool_and(
        f.nome ilike '%' ||
          replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') ||
          '%'
      )
      from unnest(v_palavras) as w
    )
    order by f.nome
    limit 10;
end;
$$;

revoke all on function public.buscar_funcionarios_checkin_evento(text, text) from public;
grant execute on function public.buscar_funcionarios_checkin_evento(text, text) to anon, authenticated;

-- 3) Registro da presença pelo check-in público
create or replace function public.registrar_presenca_checkin(
  p_codigo text,
  p_nome text,
  p_funcionario_id uuid,
  p_setor text,
  p_empresa text,
  p_foto text,
  p_latitude double precision,
  p_longitude double precision,
  p_precisao double precision
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_evento public.eventos;
  v_nome text := left(trim(coalesce(p_nome, '')), 120);
  v_matricula text := null;
  v_setor text := left(trim(coalesce(p_setor, '')), 80);
  v_empresa text := left(trim(coalesce(p_empresa, '')), 80);
  v_foto text := nullif(trim(coalesce(p_foto, '')), '');
  v_distancia double precision;
  v_folga double precision;
begin
  v_evento := public.checkin_evento_aberto(p_codigo);

  if v_evento.id is null then
    raise exception 'Presença bloqueada: o evento não está aberto ou está fora do horário.';
  end if;

  if v_nome = '' or v_setor = '' or v_empresa = '' then
    raise exception 'Preencha nome, setor e empresa.';
  end if;

  -- Funcionário escolhido: nome e matrícula vêm do cadastro
  if p_funcionario_id is not null then
    select f.nome, f.matricula
      into v_nome, v_matricula
    from public.funcionarios f
    where f.id = p_funcionario_id;

    if not found then
      raise exception 'Funcionário não encontrado. Tente de novo.';
    end if;
  end if;

  -- Local do evento: confere a distância (150 m + folga de até 100 m)
  if v_evento.latitude is not null and v_evento.longitude is not null then
    if p_latitude is null or p_longitude is null then
      raise exception 'Este evento exige localização. Permita o acesso à localização e tente novamente.';
    end if;

    v_distancia := 6371000 * 2 * asin(sqrt(
      power(sin(radians(p_latitude - v_evento.latitude::double precision) / 2), 2) +
      cos(radians(v_evento.latitude::double precision)) * cos(radians(p_latitude)) *
      power(sin(radians(p_longitude - v_evento.longitude::double precision) / 2), 2)
    ));

    v_folga := least(greatest(coalesce(p_precisao, 0), 0), 100);

    if v_distancia - v_folga > 150 then
      raise exception 'Você não está no local do evento.';
    end if;
  end if;

  -- Selfie: precisa ser um arquivo enviado para a pasta deste evento
  if v_foto is not null then
    if v_foto not like v_evento.id::text || '/%'
       or not exists (
         select 1 from storage.objects o
         where o.bucket_id = 'selfies' and o.name = v_foto
       ) then
      raise exception 'Selfie não encontrada. Tire a foto de novo.';
    end if;
  elsif coalesce(v_evento.exigir_selfie, false) then
    raise exception 'Selfie obrigatória.';
  end if;

  -- O gatilho do banco ainda confere evento aberto e carimba a hora.
  -- Presença repetida: o índice único recusa com o erro 23505.
  insert into public.presencas
    (evento_id, funcionario_id, nome, matricula, setor, empresa, foto_url)
  values
    (v_evento.id, p_funcionario_id, v_nome, v_matricula, v_setor, v_empresa, v_foto);

  return v_nome;
end;
$$;

revoke all on function public.registrar_presenca_checkin(text, text, uuid, text, text, text, double precision, double precision, double precision) from public;
grant execute on function public.registrar_presenca_checkin(text, text, uuid, text, text, text, double precision, double precision, double precision) to anon, authenticated;
