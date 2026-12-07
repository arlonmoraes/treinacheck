-- ETAPA 2d (parte 2): regras de eventos unificadas e visibilidade por setor.
--
-- Antes: 8 regras sobrepostas em "eventos"; qualquer usuário logado lia
-- todos os eventos e todas as presenças (o filtro por setor existia só na
-- tela). Agora o banco aplica a mesma regra que a tela "Eventos" já usa.
--
-- Quem enxerga um evento:
--   - admin: todos
--   - quem criou o evento
--   - quem é do mesmo setor do evento
--   - setor EHS: também DDS, Integração e Ginástica Laboral de qualquer setor
--   - setor RH: também Treinamento e Integração de qualquer setor
--   - setor GARANTIA DA QUALIDADE: também DDQ e Gestão de Mudança de qualquer setor
--
-- Pré-requisito: parte 1 aplicada e o código que usa ultimo_codigo_evento
-- publicado.

-- 1) Remove as regras antigas de eventos
drop policy if exists "Admins têm acesso total aos eventos" on public.eventos;
drop policy if exists "Deleta evento" on public.eventos;
drop policy if exists "Apenas admins criam eventos" on public.eventos;
drop policy if exists "Permitir criacao de eventos para responsaveis" on public.eventos;
drop policy if exists "Permitir criação de eventos para responsáveis" on public.eventos;
drop policy if exists "Controle de acesso a eventos por perfil" on public.eventos;
drop policy if exists "Visualização liberada para logados" on public.eventos;
drop policy if exists "Só atualiza o próprio evento" on public.eventos;

-- 2) Leitura: admin, dono, mesmo setor ou tipo liberado para o setor
create policy eventos_leitura on public.eventos
for select to authenticated
using (
  usuario_id = (select auth.uid())
  or exists (
    select 1
    from public.perfis p
    where p.id = (select auth.uid())
      and (
        lower(trim(p.role)) = 'admin'
        or (
          trim(coalesce(p.setor, '')) <> ''
          and upper(trim(p.setor)) = upper(trim(eventos.setor))
        )
        or (upper(trim(p.setor)) = 'EHS'
            and eventos.tipo in ('DDS', 'Integração', 'Ginástica Laboral'))
        or (upper(trim(p.setor)) = 'RH'
            and eventos.tipo in ('Treinamento', 'Integração'))
        or (upper(trim(p.setor)) = 'GARANTIA DA QUALIDADE'
            and eventos.tipo in ('DDQ', 'Gestão de Mudança'))
      )
  )
);

-- 3) Criação: admin ou responsável, sempre em seu próprio nome
create policy eventos_criar on public.eventos
for insert to authenticated
with check (
  usuario_id = (select auth.uid())
  and exists (
    select 1
    from public.perfis p
    where p.id = (select auth.uid())
      and lower(trim(p.role)) in ('admin', 'responsavel')
  )
);

-- 4) Alteração: só admin (igual ao efeito das regras antigas)
create policy eventos_alterar on public.eventos
for update to authenticated
using (
  exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid()) and lower(trim(p.role)) = 'admin'
  )
)
with check (
  exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid()) and lower(trim(p.role)) = 'admin'
  )
);

-- 5) Exclusão: dono do evento ou admin
create policy eventos_excluir on public.eventos
for delete to authenticated
using (
  usuario_id = (select auth.uid())
  or exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid()) and lower(trim(p.role)) = 'admin'
  )
);

-- 6) Presenças: só de eventos que o usuário enxerga
--    (a subconsulta em eventos já passa pela regra eventos_leitura)
drop policy if exists presencas_leitura_logados on public.presencas;

create policy presencas_leitura_por_evento on public.presencas
for select to authenticated
using (
  exists (
    select 1 from public.eventos e where e.id = presencas.evento_id
  )
);
