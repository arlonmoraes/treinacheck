-- DESFAZ a etapa 2d (parte 2): volta às regras de antes.

drop policy if exists eventos_leitura on public.eventos;
drop policy if exists eventos_criar on public.eventos;
drop policy if exists eventos_alterar on public.eventos;
drop policy if exists eventos_excluir on public.eventos;
drop policy if exists presencas_leitura_por_evento on public.presencas;

create policy "Admins têm acesso total aos eventos" on public.eventos
for all to authenticated
using (exists (select 1 from perfis where perfis.id = auth.uid() and perfis.role = 'admin'))
with check (exists (select 1 from perfis where perfis.id = auth.uid() and perfis.role = 'admin'));

create policy "Deleta evento" on public.eventos
for delete to public
using (usuario_id = auth.uid() or usuario_id is null);

create policy "Apenas admins criam eventos" on public.eventos
for insert to public
with check (exists (select 1 from perfis where perfis.id = auth.uid() and perfis.role = 'admin'));

create policy "Permitir criacao de eventos para responsaveis" on public.eventos
for insert to authenticated
with check (auth.uid() in (select perfis.id from perfis where perfis.role = any (array['responsavel', 'admin'])));

create policy "Permitir criação de eventos para responsáveis" on public.eventos
for insert to authenticated
with check (exists (
  select 1 from funcionarios f join perfis p on f.perfil_id = p.id
  where f.id = auth.uid() and p.role = 'responsavel'
));

create policy "Controle de acesso a eventos por perfil" on public.eventos
for select to public
using (
  exists (select 1 from perfis where perfis.id = auth.uid() and lower(trim(perfis.role)) = 'admin')
  or usuario_id = auth.uid()
);

create policy "Visualização liberada para logados" on public.eventos
for select to public
using (auth.role() = 'authenticated');

create policy "Só atualiza o próprio evento" on public.eventos
for update to public
using (
  auth.uid() = usuario_id
  and exists (select 1 from perfis where perfis.id = auth.uid() and perfis.role = 'admin')
);

create policy presencas_leitura_logados on public.presencas
for select to authenticated
using (true);
