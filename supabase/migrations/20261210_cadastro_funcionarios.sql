-- CADASTRO DE FUNCIONÁRIOS, "TREINADO" E PRESENÇAS AO VIVO
--
-- 1) funcionarios ganha a coluna "treinado". Só quem está marcado vira
--    RESPONSÁVEL (pode criar evento) ao entrar pela Microsoft. Antes,
--    qualquer pessoa da tabela virava responsável, então cadastrar um
--    funcionário novo dava permissão sem querer. Os 316 atuais ficam
--    marcados, para nada mudar para quem já usa.
--
-- 2) Só admin cadastra e altera funcionários (não existe apagar: as
--    presenças antigas apontam para o cadastro).
--
-- 3) Marcar ou desmarcar "treinado" atualiza o perfil de quem já entrou
--    no app (comum <-> responsável). Admin nunca é alterado.
--
-- 4) A regra do primeiro login passa a olhar "treinado" e ganha
--    search_path fixo (aviso de segurança do Supabase).
--
-- 5) Presenças entram no tempo real do Supabase: a lista do evento e o
--    Dashboard atualizam sozinhos. (O Dashboard já tentava, mas a tabela
--    nunca tinha sido ligada ao tempo real.) As regras de acesso valem
--    também aqui: cada pessoa só recebe presenças de eventos que enxerga.
--
-- Pode aplicar antes do código novo.
-- Para desfazer: supabase/rollback/20261210_cadastro_funcionarios_desfazer.sql

-- 1) Treinado
alter table public.funcionarios
  add column if not exists treinado boolean not null default false;

update public.funcionarios set treinado = true where treinado = false;

-- 2) Admin cadastra e altera
create or replace function public.e_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid())
      and lower(trim(p.role)) = 'admin'
  );
$$;

revoke all on function public.e_admin() from public, anon;
grant execute on function public.e_admin() to authenticated;

drop policy if exists funcionarios_cadastrar_admin on public.funcionarios;
create policy funcionarios_cadastrar_admin
  on public.funcionarios
  for insert
  to authenticated
  with check (public.e_admin());

drop policy if exists funcionarios_alterar_admin on public.funcionarios;
create policy funcionarios_alterar_admin
  on public.funcionarios
  for update
  to authenticated
  using (public.e_admin())
  with check (public.e_admin());

-- 3) "Treinado" atualiza o perfil de quem já entrou no app
--    (mesma comparação do primeiro login: parte do e-mail antes do @,
--    com pontos trocados por espaços, contida no nome)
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

revoke all on function public.funcionario_treinado_atualiza_perfil() from public, anon, authenticated;

drop trigger if exists trg_funcionario_treinado on public.funcionarios;
create trigger trg_funcionario_treinado
  before insert or update on public.funcionarios
  for each row execute function public.funcionario_treinado_atualiza_perfil();

-- 4) Primeiro login: só "treinado" vira responsável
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

-- 5) Tempo real das presenças
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'presencas'
  ) then
    alter publication supabase_realtime add table public.presencas;
  end if;
end $$;

-- 6) Histórico de um funcionário: todas as presenças e ausências
--    justificadas, com os dados do evento. Liga a presença ao cadastro
--    pelo id, pela matrícula ou pelo nome igual (a maioria das presenças
--    antigas só tem matrícula). SECURITY INVOKER: valem as regras de
--    acesso, então o responsável só vê eventos que já enxerga.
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

revoke all on function public.historico_funcionario(uuid) from public, anon;
grant execute on function public.historico_funcionario(uuid) to authenticated;
