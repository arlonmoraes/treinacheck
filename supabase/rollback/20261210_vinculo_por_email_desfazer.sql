-- Desfaz 20261210_vinculo_por_email.sql: volta as versões anteriores
-- (as de 20261210_cadastro_funcionarios.sql e a busca de antes)

create or replace function public.funcionario_treinado_atualiza_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid;
begin
  if tg_op = 'UPDATE' and new.treinado is not distinct from old.treinado then
    return new;
  end if;

  v_usuario := new.perfil_id;

  if v_usuario is null then
    -- Partes curtas (ex.: "ti@") batem com nomes demais: exige 4+ letras
    -- e prefere a parte mais longa (mais específica)
    select u.id into v_usuario
    from auth.users u
    where length(split_part(u.email, '@', 1)) >= 4
      and trim(upper(new.nome)) like
        '%' || upper(replace(split_part(u.email, '@', 1), '.', ' ')) || '%'
    order by length(split_part(u.email, '@', 1)) desc
    limit 1;
  end if;

  if v_usuario is null then
    return new;
  end if;

  if new.treinado then
    update public.perfis
    set role = 'responsavel',
        nome = new.nome,
        setor = coalesce(new.setor, setor)
    where id = v_usuario
      and lower(trim(role)) = 'comum';

    new.perfil_id := v_usuario;
  else
    update public.perfis
    set role = 'comum'
    where id = v_usuario
      and lower(trim(role)) = 'responsavel';
  end if;

  return new;
end;
$$;

create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_funcionario record;
  v_primeiro_nome text;
begin
  -- Parte do e-mail antes do @ (ex.: beatriz.guedes -> BEATRIZ GUEDES)
  v_primeiro_nome := split_part(new.email, '@', 1);

  select f.nome, f.setor
    into v_funcionario
  from public.funcionarios f
  where f.treinado
    and length(v_primeiro_nome) >= 4
    and trim(upper(f.nome)) like '%' || upper(replace(v_primeiro_nome, '.', ' ')) || '%'
  limit 1;

  if found then
    insert into public.perfis (id, role, nome, setor)
    values (new.id, 'responsavel', v_funcionario.nome, v_funcionario.setor)
    on conflict (id) do update
    set nome = excluded.nome,
        setor = excluded.setor,
        role = 'responsavel';

    update public.funcionarios
    set perfil_id = new.id
    where trim(upper(nome)) = trim(upper(v_funcionario.nome));
  else
    insert into public.perfis (id, role, nome, setor)
    values (new.id, 'comum', new.email, 'GERAL')
    on conflict (id) do nothing;
  end if;

  return new;
end;
$$;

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
    or upper(trim(p.nome)) = f.nome
  join public.eventos e on e.id = p.evento_id

  union all

  select 'ausencia_justificada', e.id, e.titulo, e.tipo, e.tema, e.data,
         e.hora_inicio, e.hora_fim, e.local, e.instrutor, e.instrutor_2,
         a.criado_em, a.motivo
  from f
  join public.ausencias_justificadas a
    on a.funcionario_id = f.id
    or (f.matricula is not null and trim(a.matricula) = f.matricula)
    or upper(trim(a.nome)) = f.nome
  join public.eventos e on e.id = a.evento_id

  order by 6 desc, 7 desc;
$$;

drop function if exists public.email_bate_com_nome(text, text);
drop function if exists public.sem_acento(text);
drop index if exists public.funcionarios_perfil_id_idx;
drop index if exists public.presencas_funcionario_id_idx;
