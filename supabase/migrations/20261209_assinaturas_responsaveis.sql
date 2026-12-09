-- ASSINATURAS DOS RESPONSÁVEIS: o instrutor/responsável assina a lista do
-- evento para comprovar que foi ele quem conduziu. Até 2 responsáveis.
--
-- O que muda:
--   1) eventos ganha a coluna opcional "instrutor_2" (segundo responsável).
--      Eventos sem ela continuam com um só responsável e um só campo de
--      assinatura.
--   2) nova tabela assinaturas_evento: uma assinatura por posição
--      (1 = responsável principal, 2 = segundo responsável) em cada evento.
--      A imagem da assinatura (PNG pequeno) fica gravada na própria linha;
--      a data e a hora vêm do banco, e fica registrado qual usuário estava
--      logado no momento.
--
-- Quem lê: quem enxerga o evento (mesma regra das presenças).
-- Quem assina: admin, quem criou o evento ou responsável do mesmo setor
--   (função pode_gerenciar_evento, criada com as ausências justificadas).
-- Quem apaga uma assinatura: só admin. Não existe alteração: para trocar,
--   o admin apaga e a pessoa assina de novo.
--
-- Pré-requisito: 20261207_ausencias_justificadas.sql já aplicado.
-- Pode aplicar antes ou depois de publicar o código novo: o app continua
-- funcionando nos dois casos (sem a tabela, a área de assinaturas só
-- mostra um aviso).
--
-- Para desfazer: supabase/rollback/20261209_assinaturas_responsaveis_desfazer.sql

-- 1) Segundo responsável (opcional)
alter table public.eventos
  add column if not exists instrutor_2 text;

-- 2) Tabela
create table if not exists public.assinaturas_evento (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  ordem smallint not null check (ordem in (1, 2)),
  nome text not null check (trim(nome) <> ''),
  imagem text not null check (
    imagem like 'data:image/png;base64,%'
    and length(imagem) <= 500000
  ),
  assinado_por uuid not null default auth.uid() references auth.users(id),
  assinado_em timestamptz not null default now(),
  unique (evento_id, ordem)
);

create index if not exists assinaturas_evento_evento_idx
  on public.assinaturas_evento (evento_id);

-- A data e a hora são sempre as do banco (o aparelho não escolhe)
create or replace function public.assinatura_hora_do_banco()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.assinado_em := now();
  return new;
end;
$$;

drop trigger if exists assinaturas_evento_hora on public.assinaturas_evento;
create trigger assinaturas_evento_hora
  before insert on public.assinaturas_evento
  for each row execute function public.assinatura_hora_do_banco();

-- 3) Regras de acesso
alter table public.assinaturas_evento enable row level security;

revoke all on public.assinaturas_evento from anon;
grant select, insert, delete on public.assinaturas_evento to authenticated;

drop policy if exists assinaturas_leitura_por_evento on public.assinaturas_evento;
create policy assinaturas_leitura_por_evento on public.assinaturas_evento
for select to authenticated
using (
  exists (select 1 from public.eventos e where e.id = assinaturas_evento.evento_id)
);

drop policy if exists assinaturas_registrar on public.assinaturas_evento;
create policy assinaturas_registrar on public.assinaturas_evento
for insert to authenticated
with check (
  assinado_por = (select auth.uid())
  and public.pode_gerenciar_evento(evento_id)
);

drop policy if exists assinaturas_remover_admin on public.assinaturas_evento;
create policy assinaturas_remover_admin on public.assinaturas_evento
for delete to authenticated
using (
  exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid()) and lower(trim(p.role)) = 'admin'
  )
);
