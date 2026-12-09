-- DESFAZ o resumo do Dashboard no banco.
-- Atenção: só rode depois de voltar o código do Dashboard para a versão
-- que soma as presenças no navegador.

drop function if exists public.resumo_dashboard();
