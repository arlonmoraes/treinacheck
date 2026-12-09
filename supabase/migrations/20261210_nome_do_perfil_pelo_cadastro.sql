-- Perfil ligado a um funcionário usa o nome completo do cadastro
-- (alguns perfis ligados ainda estavam só com o primeiro nome).
-- Só muda o nome; papel e setor ficam como estão.
--
-- Para desfazer: não há volta automática (os nomes antigos eram só o
-- primeiro nome); se precisar, ajuste o nome em perfis manualmente.

update public.perfis p
set nome = trim(f.nome)
from public.funcionarios f
where f.perfil_id = p.id
  and upper(trim(f.nome)) <> upper(trim(coalesce(p.nome, '')));
