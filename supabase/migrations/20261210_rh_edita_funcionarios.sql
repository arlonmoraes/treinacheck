-- RH TAMBÉM CADASTRA E EDITA FUNCIONÁRIOS
--
-- Antes só o admin. Agora também quem tem perfil do setor RH (responsável
-- ou admin), porque é o RH quem recebe os funcionários novos. Vale para
-- tudo na tela Funcionários, inclusive a marcação "Treinado (pode criar
-- eventos)". Continua sem existir apagar.
--
-- Para desfazer: supabase/rollback/20261210_rh_edita_funcionarios_desfazer.sql

create or replace function public.pode_editar_funcionarios()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid())
      and (
        lower(trim(p.role)) = 'admin'
        or (
          lower(trim(p.role)) = 'responsavel'
          and upper(trim(p.setor)) in ('RH', 'RECURSOS HUMANOS')
        )
      )
  );
$$;

revoke all on function public.pode_editar_funcionarios() from public, anon;
grant execute on function public.pode_editar_funcionarios() to authenticated;

drop policy if exists funcionarios_cadastrar_admin on public.funcionarios;
drop policy if exists funcionarios_cadastrar_admin_rh on public.funcionarios;
create policy funcionarios_cadastrar_admin_rh
  on public.funcionarios
  for insert
  to authenticated
  with check (public.pode_editar_funcionarios());

drop policy if exists funcionarios_alterar_admin on public.funcionarios;
drop policy if exists funcionarios_alterar_admin_rh on public.funcionarios;
create policy funcionarios_alterar_admin_rh
  on public.funcionarios
  for update
  to authenticated
  using (public.pode_editar_funcionarios())
  with check (public.pode_editar_funcionarios());
