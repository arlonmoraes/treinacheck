-- Desfaz 20261210_rh_edita_funcionarios.sql: volta a ser só admin
drop policy if exists funcionarios_cadastrar_admin_rh on public.funcionarios;
drop policy if exists funcionarios_alterar_admin_rh on public.funcionarios;

create policy funcionarios_cadastrar_admin
  on public.funcionarios for insert to authenticated
  with check (public.e_admin());

create policy funcionarios_alterar_admin
  on public.funcionarios for update to authenticated
  using (public.e_admin()) with check (public.e_admin());

drop function if exists public.pode_editar_funcionarios();
