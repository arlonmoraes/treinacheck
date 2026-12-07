-- DESFAZ a etapa 2b (parte 2): reabre a leitura anônima de eventos e
-- funcionários, como estava logo após a etapa 2a.

create policy eventos_select on public.eventos for select to anon using (true);

drop policy if exists funcionarios_leitura_logados on public.funcionarios;

create policy funcionarios_leitura
  on public.funcionarios
  for select
  to anon, authenticated
  using (true);
