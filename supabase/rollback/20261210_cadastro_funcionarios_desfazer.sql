-- Desfaz 20261210_cadastro_funcionarios.sql
-- (perfis já promovidos/rebaixados pelo "treinado" não voltam sozinhos)

alter publication supabase_realtime drop table public.presencas;

drop trigger if exists trg_funcionario_treinado on public.funcionarios;
drop function if exists public.funcionario_treinado_atualiza_perfil();

drop policy if exists funcionarios_cadastrar_admin on public.funcionarios;
drop policy if exists funcionarios_alterar_admin on public.funcionarios;
drop function if exists public.e_admin();
drop function if exists public.historico_funcionario(uuid);

-- Volta a regra antiga do primeiro login (qualquer funcionário vira responsável)
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_funcionario record;
begin
  select f.nome, f.setor into v_funcionario
  from public.funcionarios f
  where trim(upper(f.nome)) like '%' || upper(replace(split_part(new.email, '@', 1), '.', ' ')) || '%'
  limit 1;

  if found then
    insert into public.perfis (id, role, nome, setor)
    values (new.id, 'responsavel', v_funcionario.nome, v_funcionario.setor)
    on conflict (id) do update
    set nome = excluded.nome, setor = excluded.setor, role = 'responsavel';

    update public.funcionarios set perfil_id = new.id
    where trim(upper(nome)) = trim(upper(v_funcionario.nome));
  else
    insert into public.perfis (id, role, nome, setor)
    values (new.id, 'comum', new.email, 'GERAL')
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

alter table public.funcionarios drop column if exists treinado;
