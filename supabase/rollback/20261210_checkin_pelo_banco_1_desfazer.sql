-- DESFAZ o check-in pelo banco (parte 1).
-- Atenção: só rode depois de desfazer a parte 2
-- (20261210_checkin_pelo_banco_2_desfazer.sql) e de voltar o código da
-- página de check-in para a versão que grava direto na tabela.

drop function if exists public.registrar_presenca_checkin(text, text, uuid, text, text, text, double precision, double precision, double precision);
drop function if exists public.buscar_funcionarios_checkin_evento(text, text);
drop function if exists public.checkin_evento_aberto(text);
