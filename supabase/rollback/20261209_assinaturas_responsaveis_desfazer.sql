-- DESFAZ as assinaturas dos responsáveis.
-- ATENÇÃO: apaga todas as assinaturas já feitas e os nomes de segundo
-- responsável cadastrados nos eventos. Exporte os PDFs antes se precisar
-- guardar.
--
-- Publique antes o código sem a coluna instrutor_2 (ou mantenha a coluna,
-- apagando só a linha do "alter table" abaixo): a tela de criar evento
-- grava instrutor_2 quando o campo é preenchido.

drop table if exists public.assinaturas_evento;
drop function if exists public.assinatura_hora_do_banco();
alter table public.eventos drop column if exists instrutor_2;
