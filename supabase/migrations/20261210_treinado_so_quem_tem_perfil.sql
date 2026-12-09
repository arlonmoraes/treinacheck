-- "TREINADO" SÓ PARA QUEM JÁ É RESPONSÁVEL (OU ADMIN) NA TABELA PERFIS
--
-- A migração 20261210_cadastro_funcionarios marcou os 316 funcionários
-- como treinados. A regra correta: só é treinado quem já tem perfil de
-- responsável/admin; todos os outros são comuns (se entrarem no app,
-- entram como comum).
--
-- O gatilho trg_funcionario_treinado fica desligado durante a correção:
-- ela só acerta a marcação e não muda o papel de ninguém em perfis.
--
-- Para desfazer: supabase/rollback/20261210_treinado_so_quem_tem_perfil_desfazer.sql

alter table public.funcionarios disable trigger trg_funcionario_treinado;

-- Liga ao perfil quem tem o mesmo nome e ainda não estava ligado
update public.funcionarios f
set perfil_id = p.id
from public.perfis p
where f.perfil_id is null
  and upper(trim(f.nome)) = upper(trim(p.nome))
  and lower(trim(p.role)) in ('responsavel', 'admin');

update public.funcionarios f
set treinado = exists (
  select 1
  from public.perfis p
  where p.id = f.perfil_id
    and lower(trim(p.role)) in ('responsavel', 'admin')
);

alter table public.funcionarios enable trigger trg_funcionario_treinado;
