-- LIGAÇÃO ENTRE CONTA MICROSOFT E CADASTRO DE FUNCIONÁRIOS (correções)
--
-- Problemas encontrados na simulação:
-- 1) Primeiro login comparava o e-mail como um trecho seguido do nome:
--    zezinho.claude NÃO achava "ZEZINHO TESTE DA SILVA CLAUDE" (nome do
--    meio). Um treinado com nome do meio entrava como comum.
-- 2) Quem não era achado ficava com perfil SEM NOME (o outro gatilho já
--    tinha criado o perfil e o "on conflict do nothing" não preenchia).
-- 3) Ligação podia pegar a pessoa errada: sem exigir candidato único, sem
--    ignorar quem já está ligado e religando pelo nome (podia roubar a
--    ligação de outro perfil). Cadastrar um funcionário NÃO treinado
--    podia rebaixar um responsável de nome parecido.
-- 4) Busca do check-in diferenciava acento (gonçalves x GONCALVES).
-- 5) Histórico juntava presença de outra pessoa com o mesmo nome mesmo
--    quando a presença tinha outra matrícula.
-- 6) Renomear um funcionário ligado não atualizava o nome do perfil.
--
-- Regra nova de ligação: TODAS as partes do e-mail antes do @ (separadas
-- por ponto, hífen ou _; pelo menos duas partes) aparecem como palavras
-- inteiras no nome, sem acento, e existe UM único candidato ainda não
-- ligado. Na dúvida, não liga (o admin resolve).
--
-- Para desfazer: supabase/rollback/20261210_vinculo_por_email_desfazer.sql

-- Texto sem acento e em maiúsculas
create or replace function public.sem_acento(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(translate(
    coalesce(p, ''),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
    'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'
  ));
$$;

-- O e-mail (parte antes do @) "bate" com o nome?
create or replace function public.email_bate_com_nome(p_email text, p_nome text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  with partes as (
    select w
    from unnest(regexp_split_to_array(
      public.sem_acento(split_part(coalesce(p_email, ''), '@', 1)), '[._-]+'
    )) as w
    where length(w) >= 2
  ),
  palavras as (
    select array(
      select unnest(regexp_split_to_array(trim(public.sem_acento(p_nome)), '\s+'))
    ) as lista
  )
  select count(*) >= 2 and bool_and(w = any(palavras.lista))
  from partes, palavras
  group by palavras.lista;
$$;

revoke all on function public.email_bate_com_nome(text, text) from public, anon;

-- Primeiro login
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_func public.funcionarios;
begin
  select array_agg(f.id) into v_ids
  from public.funcionarios f
  where f.perfil_id is null
    and public.email_bate_com_nome(new.email, f.nome);

  if coalesce(array_length(v_ids, 1), 0) = 1 then
    select * into v_func from public.funcionarios where id = v_ids[1];

    insert into public.perfis (id, role, nome, setor)
    values (
      new.id,
      case when v_func.treinado then 'responsavel' else 'comum' end,
      trim(v_func.nome),
      coalesce(v_func.setor, 'GERAL')
    )
    on conflict (id) do update
    set role = excluded.role,
        nome = excluded.nome,
        setor = excluded.setor;

    -- Liga pelo id (nunca pelo nome) sem passar pelo gatilho de "treinado"
    update public.funcionarios
    set perfil_id = new.id
    where id = v_func.id;
  else
    -- Não achou (ou achou mais de um): comum, com o e-mail como nome
    insert into public.perfis (id, role, nome, setor)
    values (new.id, 'comum', new.email, 'GERAL')
    on conflict (id) do update
    set nome = coalesce(public.perfis.nome, excluded.nome);
  end if;

  return new;
end;
$$;

-- Marcar/desmarcar "treinado" e renomear no cadastro
create or replace function public.funcionario_treinado_atualiza_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid;
  v_ids uuid[];
begin
  -- Renomeou um funcionário ligado: o perfil acompanha
  if tg_op = 'UPDATE'
     and new.perfil_id is not null
     and new.nome is distinct from old.nome then
    update public.perfis set nome = trim(new.nome) where id = new.perfil_id;
  end if;

  -- Cadastro novo sem "treinado" não mexe em ninguém
  if tg_op = 'INSERT' and not new.treinado then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.treinado is not distinct from old.treinado then
    return new;
  end if;

  v_usuario := new.perfil_id;

  -- Sem ligação: procura UMA conta que bata com o nome e que ainda não
  -- esteja ligada a outro funcionário
  if v_usuario is null then
    select array_agg(u.id) into v_ids
    from auth.users u
    where public.email_bate_com_nome(u.email, new.nome)
      and not exists (
        select 1 from public.funcionarios f2
        where f2.perfil_id = u.id and f2.id <> new.id
      );

    if coalesce(array_length(v_ids, 1), 0) = 1 then
      v_usuario := v_ids[1];
      new.perfil_id := v_usuario;
    end if;
  end if;

  if v_usuario is null then
    return new;
  end if;

  if new.treinado then
    update public.perfis
    set role = 'responsavel',
        nome = trim(new.nome),
        setor = coalesce(new.setor, setor)
    where id = v_usuario
      and lower(trim(role)) = 'comum';
  else
    update public.perfis
    set role = 'comum'
    where id = v_usuario
      and lower(trim(role)) = 'responsavel';
  end if;

  return new;
end;
$$;

-- Busca do check-in sem diferenciar acento
create or replace function public.buscar_funcionarios_checkin_evento(p_codigo text, p_nome text)
returns table(id uuid, nome text, setor text)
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
        public.sem_acento(f.nome) like '%' ||
          replace(replace(replace(public.sem_acento(w), '\', '\\'), '%', '\%'), '_', '\_') ||
          '%'
      )
      from unnest(v_palavras) as w
    )
    order by f.nome
    limit 10;
end;
$$;

-- Histórico: nome igual só conta quando a presença não tem matrícula
create or replace function public.historico_funcionario(p_funcionario uuid)
returns table (
  situacao text,
  evento_id uuid,
  titulo text,
  tipo text,
  tema text,
  data date,
  hora_inicio time,
  hora_fim time,
  local text,
  instrutor text,
  instrutor_2 text,
  registrado_em timestamptz,
  motivo text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with f as (
    select id,
           nullif(trim(matricula), '') as matricula,
           upper(trim(nome)) as nome
    from public.funcionarios
    where id = p_funcionario
  )
  select 'presente', e.id, e.titulo, e.tipo, e.tema, e.data, e.hora_inicio,
         e.hora_fim, e.local, e.instrutor, e.instrutor_2, p.data_hora, null
  from f
  join public.presencas p
    on p.funcionario_id = f.id
    or (f.matricula is not null and trim(p.matricula) = f.matricula)
    or (nullif(trim(p.matricula), '') is null and upper(trim(p.nome)) = f.nome)
  join public.eventos e on e.id = p.evento_id

  union all

  select 'ausencia_justificada', e.id, e.titulo, e.tipo, e.tema, e.data,
         e.hora_inicio, e.hora_fim, e.local, e.instrutor, e.instrutor_2,
         a.criado_em, a.motivo
  from f
  join public.ausencias_justificadas a
    on a.funcionario_id = f.id
    or (f.matricula is not null and trim(a.matricula) = f.matricula)
    or (nullif(trim(a.matricula), '') is null and upper(trim(a.nome)) = f.nome)
  join public.eventos e on e.id = a.evento_id

  order by 6 desc, 7 desc;
$$;

-- Índices que o Supabase apontou como faltando (ligações mais usadas)
create index if not exists funcionarios_perfil_id_idx on public.funcionarios (perfil_id);
create index if not exists presencas_funcionario_id_idx on public.presencas (funcionario_id);
