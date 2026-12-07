-- ETAPA 2a — Fecha o que o app não usa
--
-- Antes: qualquer pessoa sem login podia ler, alterar e apagar perfis,
-- funcionários, presenças e eventos (inclusive virar admin).
--
-- Depois:
--   Sem login  -> lê eventos e funcionários, registra presença. Mais nada.
--   Com login  -> lê o próprio perfil, lê presenças, registra presença,
--                 apaga presenças só dos próprios eventos (admin: de todos).
--                 Eventos seguem com as regras que já existiam para logados.
--
-- Não muda nada no código do app. Para desfazer, rode o arquivo
-- supabase/rollback/20261207_etapa_2a_desfazer.sql
--
-- Obs.: as permissões (GRANT) ficam como estão de propósito. As regras de
-- "eventos" consultam "perfis", e tirar o GRANT do anônimo faria a página
-- pública de check-in falhar com "permission denied".

-- ───────────── EVENTOS: anônimo só lê ─────────────
drop policy if exists eventos_insert on public.eventos;
drop policy if exists eventos_update on public.eventos;
drop policy if exists eventos_delete on public.eventos;

-- ───────────── FUNCIONÁRIOS: só leitura ─────────────
alter table public.funcionarios enable row level security;

drop policy if exists funcionarios_select on public.funcionarios;
drop policy if exists funcionarios_insert on public.funcionarios;
drop policy if exists funcionarios_update on public.funcionarios;
drop policy if exists funcionarios_delete on public.funcionarios;

create policy funcionarios_leitura
  on public.funcionarios
  for select
  to anon, authenticated
  using (true);

-- ───────────── PRESENÇAS ─────────────
alter table public.presencas enable row level security;

drop policy if exists presencas_select on public.presencas;
drop policy if exists presencas_insert on public.presencas;
drop policy if exists presencas_update on public.presencas;
drop policy if exists presencas_delete on public.presencas;
drop policy if exists "Deleta presencas" on public.presencas;

-- Registrar presença: check-in público e scanner.
-- (o gatilho trg_validar_evento_presenca continua exigindo evento aberto
--  e dentro do horário)
create policy presencas_registrar
  on public.presencas
  for insert
  to anon, authenticated
  with check (true);

-- Ler presenças: só quem está logado
create policy presencas_leitura_logados
  on public.presencas
  for select
  to authenticated
  using (true);

-- Apagar presenças: dono do evento ou admin
create policy presencas_excluir_dono_ou_admin
  on public.presencas
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.eventos e
      where e.id = presencas.evento_id
        and e.usuario_id = auth.uid()
    )
    or exists (
      select 1
      from public.perfis p
      where p.id = auth.uid()
        and lower(trim(p.role)) = 'admin'
    )
  );

-- ───────────── PERFIS: cada um lê só o seu ─────────────
alter table public.perfis enable row level security;

create policy perfis_ler_proprio
  on public.perfis
  for select
  to authenticated
  using (id = auth.uid());

-- ───────────── TERCEIROS EVENTUAIS: tabela não usada pelo app ─────────────
alter table public.terceiros_eventuais enable row level security;
