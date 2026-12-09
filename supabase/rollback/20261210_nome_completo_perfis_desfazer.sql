-- Desfaz 20261210_nome_completo_perfis.sql: nomes antigos, desliga e desmarca
alter table public.funcionarios disable trigger trg_funcionario_treinado;

with antigos(email, nome) as (
  values
    ('adilson.santos','Adilson Santos'),('adriana.paula','Adriana'),('andrea.oliveira','Andrea'),
    ('ariele.alves','Ariele'),('cleverson.camargo','Cleverson'),('dayane.belalva','Dayane'),
    ('edison.filho','Edison'),('eduardo.silva','EDUARDO SILVA'),('gabriele.cruz','Gabriele'),
    ('isaura.barroso','Isaura'),('jairo.barbosa','Jairo'),('jaqueline.delafiori','Jaqueline'),
    ('johnatan.souza','Johnatan'),('jose.santos','Jose Santos'),('livia.silva','Livia'),
    ('luiz.francisco','Luiz Francisco'),('marcio.fuscaldi','Marcio'),('maria.piani','Maria Alessandra'),
    ('marina.alcantara','Marina'),('mario.vergani','Mario'),('nelson.araujo','Nelson Junior'),
    ('robert.bosco','Robert Allan'),('rodrigo.mota','Rodrigo'),('roger.morais','Roger')
),
alvo as (
  select u.id, antigos.nome
  from antigos join auth.users u on lower(split_part(u.email, '@', 1)) = antigos.email
),
volta as (
  update public.perfis p set nome = alvo.nome from alvo where p.id = alvo.id returning p.id
)
update public.funcionarios f
set perfil_id = null, treinado = false
from alvo
where f.perfil_id = alvo.id;

alter table public.funcionarios enable trigger trg_funcionario_treinado;
