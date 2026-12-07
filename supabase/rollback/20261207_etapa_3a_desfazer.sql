-- DESFAZ a etapa 3a: tira os bloqueios e devolve as presenças removidas.

drop index if exists public.presencas_unica_por_matricula;
drop index if exists public.presencas_unica_por_nome_empresa;
drop index if exists public.presencas_evento_id_idx;

-- Os gatilhos só deixam inserir presença em evento aberto e no horário, e
-- trocam a hora pela atual; para devolver registros antigos eles são
-- desligados só nesta operação.
alter table public.presencas disable trigger user;

insert into public.presencas
  (id, evento_id, nome, matricula, setor, empresa, data_hora, foto_url,
   funcionario_id, centro_custo, terceiro_id)
select id, evento_id, nome, matricula, setor, empresa, data_hora, foto_url,
   funcionario_id, centro_custo, terceiro_id
from public.presencas_duplicadas_removidas
on conflict (id) do nothing;

alter table public.presencas enable trigger user;

drop table if exists public.presencas_duplicadas_removidas;
