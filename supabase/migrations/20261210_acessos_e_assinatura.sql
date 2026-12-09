-- ACESSOS E ASSINATURA
--
-- 1) Selfies: antes qualquer pessoa logada conseguia abrir TODAS as
--    selfies do bucket. Agora só abre a selfie de um evento que a pessoa
--    já enxerga (mesmas regras de eventos e presenças: admin vê tudo; os
--    demais, o próprio setor, o que criaram e os tipos liberados).
--    Vale para as selfies novas (pasta "<id do evento>/...") e para as
--    antigas (ligadas pela presença que guarda o caminho ou o link).
--
-- 2) Funcionários: antes qualquer pessoa logada lia o cadastro inteiro
--    (nome, matrícula, setor). Agora só admin e responsável, que são quem
--    usa (ausências justificadas). O check-in público não é afetado: ele
--    usa a função buscar_funcionarios_checkin_evento.
--
-- 3) Assinaturas: grava o nome de quem estava logado ao assinar
--    (assinado_por_nome), para o PDF mostrar quem assinou de fato. Antes
--    só ficava o ID do usuário, que a tela não consegue ler.
--
-- Pode aplicar antes do código novo: nada do app atual depende do que
-- foi fechado (o usuário "comum" não usa ausências justificadas).
--
-- Para desfazer: supabase/rollback/20261210_acessos_e_assinatura_desfazer.sql

-- 1) Selfies
drop policy if exists selfies_leitura_logados on storage.objects;

create policy selfies_leitura_quem_ve_evento
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'selfies'
    and (
      exists (
        select 1 from public.eventos e
        where e.id::text = split_part(storage.objects.name, '/', 1)
      )
      or exists (
        select 1 from public.presencas p
        where p.foto_url = storage.objects.name
           or p.foto_url like '%/selfies/' || storage.objects.name
      )
    )
  );

-- 2) Funcionários
drop policy if exists funcionarios_leitura_logados on public.funcionarios;

create policy funcionarios_leitura_admin_responsavel
  on public.funcionarios
  for select
  to authenticated
  using (
    exists (
      select 1 from public.perfis p
      where p.id = (select auth.uid())
        and lower(trim(p.role)) in ('admin', 'responsavel')
    )
  );

-- 3) Assinaturas: nome de quem assinou
alter table public.assinaturas_evento
  add column if not exists assinado_por_nome text;

create or replace function public.assinatura_nome_de_quem_assinou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select coalesce(nullif(trim(p.nome), ''), u.email)
    into new.assinado_por_nome
  from auth.users u
  left join public.perfis p on p.id = u.id
  where u.id = new.assinado_por;

  return new;
end;
$$;

revoke all on function public.assinatura_nome_de_quem_assinou() from public, anon, authenticated;

drop trigger if exists trg_assinatura_nome on public.assinaturas_evento;

create trigger trg_assinatura_nome
  before insert on public.assinaturas_evento
  for each row execute function public.assinatura_nome_de_quem_assinou();

-- Preenche as assinaturas que já existem
update public.assinaturas_evento a
set assinado_por_nome = coalesce(nullif(trim(p.nome), ''), u.email)
from auth.users u
left join public.perfis p on p.id = u.id
where u.id = a.assinado_por
  and a.assinado_por_nome is null;
