-- ETAPA 2b (parte 2) — Fecha a leitura anônima de eventos e funcionários
--
-- A página pública de check-in já usa as funções buscar_evento_checkin e
-- buscar_funcionarios_checkin (parte 1), então não precisa mais ler as
-- tabelas diretamente.
--
-- Depois disto, sem login:
--   - não dá para listar eventos nem funcionários
--   - só se chega a um evento conhecendo o código do QR Code
--   - registrar presença continua funcionando
--
-- Para desfazer: supabase/rollback/20261207_etapa_2b2_desfazer.sql

drop policy if exists eventos_select on public.eventos;

drop policy if exists funcionarios_leitura on public.funcionarios;

create policy funcionarios_leitura_logados
  on public.funcionarios
  for select
  to authenticated
  using (true);
