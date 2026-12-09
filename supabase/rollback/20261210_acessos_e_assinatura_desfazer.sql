-- DESFAZ acessos e assinatura: volta como era antes.

-- 1) Selfies: qualquer pessoa logada abre todas
drop policy if exists selfies_leitura_quem_ve_evento on storage.objects;

create policy selfies_leitura_logados
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'selfies');

-- 2) Funcionários: qualquer pessoa logada lê o cadastro
drop policy if exists funcionarios_leitura_admin_responsavel on public.funcionarios;

create policy funcionarios_leitura_logados
  on public.funcionarios
  for select
  to authenticated
  using (true);

-- 3) Assinaturas: tira o nome de quem assinou
drop trigger if exists trg_assinatura_nome on public.assinaturas_evento;
drop function if exists public.assinatura_nome_de_quem_assinou();
alter table public.assinaturas_evento drop column if exists assinado_por_nome;
