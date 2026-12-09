-- Desfaz 20261210_treinado_so_quem_tem_perfil.sql: volta todos a treinado
-- (perfil_id preenchido pelo nome continua; é só uma ligação)
alter table public.funcionarios disable trigger trg_funcionario_treinado;
update public.funcionarios set treinado = true;
alter table public.funcionarios enable trigger trg_funcionario_treinado;
