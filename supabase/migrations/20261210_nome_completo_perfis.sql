-- NOME COMPLETO NOS PERFIS QUE SÓ TINHAM O PRIMEIRO NOME
--
-- Cada perfil abaixo foi conferido com o cadastro de funcionários: mesmo
-- primeiro nome, demais palavras do perfil presentes no nome completo e
-- MESMO SETOR, com um único funcionário possível. O e-mail (antes do @)
-- identifica o perfil. Além do nome, liga o funcionário ao perfil e marca
-- "treinado" (todos já são responsáveis). O papel de ninguém muda.
--
-- Ficaram de fora (setor diferente, conta compartilhada ou sem cadastro):
-- integracao.ehs (Diogenes), arlon.moraes, ingrid.rosa, cristian.camargo,
-- edimar.silva, elton.silva, gisele.souza, jose.ferrari, kemili.campos,
-- marcos.miotto, miguel.lima, pedro.campos, Ariane.
--
-- Para desfazer: supabase/rollback/20261210_nome_completo_perfis_desfazer.sql

alter table public.funcionarios disable trigger trg_funcionario_treinado;

with pares(email, funcionario) as (
  values
    ('adilson.santos', 'ADILSON MENDES DOS SANTOS'),
    ('adriana.paula', 'ADRIANA ALINGHERI DE PAULA'),
    ('andrea.oliveira', 'ANDREA MARIANO DEICHUKE OLIVEIRA'),
    ('ariele.alves', 'ARIELE CRISTINA ALVES'),
    ('cleverson.camargo', 'CLEVERSON BUENO DE CAMARGO'),
    ('dayane.belalva', 'DAYANE DE ARAUJO BELALVA'),
    ('edison.filho', 'EDISON SARTORI DINIZ FILHO'),
    ('eduardo.silva', 'EDUARDO FERNANDO DA SILVA'),
    ('gabriele.cruz', 'GABRIELE CARDOSO DA CRUZ'),
    ('isaura.barroso', 'ISAURA DOS SANTOS BARROSO'),
    ('jairo.barbosa', 'JAIRO RAFAEL DA COSTA BARBOZA'),
    ('jaqueline.delafiori', 'JAQUELINE APARECIDA DELAFIORI'),
    ('johnatan.souza', 'JOHNATAN HENRIQUE RODRIGUES'),
    ('jose.santos', 'JOSE CARLOS DOS SANTOS'),
    ('livia.silva', 'LIVIA ROCHA SILVA'),
    ('luiz.francisco', 'LUIZ RICARDO FRANCISCO'),
    ('marcio.fuscaldi', 'MARCIO TEIXEIRA FUSCALDI'),
    ('maria.piani', 'MARIA ALESSANDRA ZENOVELO PIANI'),
    ('marina.alcantara', 'MARINA TUNES DE SOUZA'),
    ('mario.vergani', 'MARIO AUGUSTO VERGANI'),
    ('nelson.araujo', 'NELSON JUNIOR BONIFACIO DE ARA'),
    ('robert.bosco', 'ROBERT ALAN DOS SANTOS BOSCO'),
    ('rodrigo.mota', 'RODRIGO CARLOS TOLEDO MOTA'),
    ('roger.morais', 'ROGER ARAUJO MORAIS')
),
ligacao as (
  select p.id as perfil_id, f.id as funcionario_id, trim(f.nome) as nome
  from pares
  join auth.users u on lower(split_part(u.email, '@', 1)) = pares.email
  join public.perfis p
    on p.id = u.id
   and lower(trim(p.role)) in ('responsavel', 'admin')
  join public.funcionarios f
    on upper(trim(f.nome)) = pares.funcionario
   and f.perfil_id is null
   and upper(trim(f.setor)) = upper(trim(p.setor))
),
nomes as (
  update public.perfis p
  set nome = l.nome
  from ligacao l
  where p.id = l.perfil_id
  returning p.id
)
update public.funcionarios f
set perfil_id = l.perfil_id,
    treinado = true
from ligacao l
where f.id = l.funcionario_id;

alter table public.funcionarios enable trigger trg_funcionario_treinado;
