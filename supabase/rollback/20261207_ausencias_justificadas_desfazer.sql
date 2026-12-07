-- DESFAZ as ausências justificadas.
-- ATENÇÃO: apaga todas as justificativas já registradas. Exporte antes se
-- precisar guardar.

drop table if exists public.ausencias_justificadas;
drop function if exists public.pode_gerenciar_evento(uuid);
