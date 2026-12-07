-- DESFAZ a etapa 2a: volta o banco exatamente ao estado anterior
-- (tudo aberto para anônimos). Use só se o app parar de funcionar.

-- PERFIS
drop policy if exists perfis_ler_proprio on public.perfis;
alter table public.perfis disable row level security;

-- TERCEIROS EVENTUAIS
alter table public.terceiros_eventuais disable row level security;

-- PRESENÇAS
drop policy if exists presencas_registrar on public.presencas;
drop policy if exists presencas_leitura_logados on public.presencas;
drop policy if exists presencas_excluir_dono_ou_admin on public.presencas;

create policy presencas_select on public.presencas for select to anon using (true);
create policy presencas_insert on public.presencas for insert to anon with check (true);
create policy presencas_update on public.presencas for update to anon using (true);
create policy presencas_delete on public.presencas for delete to anon using (true);
create policy "Deleta presencas" on public.presencas for delete to public using (true);

alter table public.presencas disable row level security;

-- FUNCIONÁRIOS
drop policy if exists funcionarios_leitura on public.funcionarios;

create policy funcionarios_select on public.funcionarios for select to anon using (true);
create policy funcionarios_insert on public.funcionarios for insert to anon with check (true);
create policy funcionarios_update on public.funcionarios for update to anon using (true);
create policy funcionarios_delete on public.funcionarios for delete to anon using (true);

alter table public.funcionarios disable row level security;

-- EVENTOS
create policy eventos_insert on public.eventos for insert to anon with check (true);
create policy eventos_update on public.eventos for update to anon using (true);
create policy eventos_delete on public.eventos for delete to anon using (true);
