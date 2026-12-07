-- AUSÊNCIAS JUSTIFICADAS: registro de quem não veio ao evento e por quê.
--
-- Quem lê: quem enxerga o evento (mesma regra das presenças).
-- Quem registra e remove: admin, quem criou o evento ou responsável do
-- mesmo setor do evento (mesma regra do botão de reabrir).

-- 1) Regra reaproveitável: o usuário logado pode gerenciar este evento?
create or replace function public.pode_gerenciar_evento(p_evento_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.eventos e
    join public.perfis p on p.id = auth.uid()
    where e.id = p_evento_id
      and (
        lower(trim(p.role)) = 'admin'
        or e.usuario_id = p.id
        or (
          lower(trim(p.role)) = 'responsavel'
          and trim(coalesce(p.setor, '')) <> ''
          and upper(trim(p.setor)) = upper(trim(coalesce(e.setor, '')))
        )
      )
  )
$$;

revoke execute on function public.pode_gerenciar_evento(uuid) from public, anon;
grant execute on function public.pode_gerenciar_evento(uuid) to authenticated;

-- 2) Tabela
create table if not exists public.ausencias_justificadas (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  funcionario_id uuid references public.funcionarios(id) on delete set null,
  nome text not null check (trim(nome) <> ''),
  matricula text,
  setor text,
  empresa text,
  motivo text not null check (trim(motivo) <> ''),
  observacao text,
  registrado_por uuid not null default auth.uid() references auth.users(id),
  criado_em timestamptz not null default now()
);

create index if not exists ausencias_justificadas_evento_idx
  on public.ausencias_justificadas (evento_id);

-- Uma justificativa por pessoa em cada evento (mesmo critério das presenças)
create unique index if not exists ausencias_unica_por_matricula
  on public.ausencias_justificadas (evento_id, (trim(matricula)))
  where nullif(trim(matricula), '') is not null;

create unique index if not exists ausencias_unica_por_nome_empresa
  on public.ausencias_justificadas (
    evento_id,
    (upper(trim(regexp_replace(nome, '\s+', ' ', 'g')))),
    (upper(trim(coalesce(empresa, ''))))
  )
  where nullif(trim(matricula), '') is null;

-- 3) Regras de acesso
alter table public.ausencias_justificadas enable row level security;

revoke all on public.ausencias_justificadas from anon;
grant select, insert, delete on public.ausencias_justificadas to authenticated;

create policy ausencias_leitura_por_evento on public.ausencias_justificadas
for select to authenticated
using (
  exists (select 1 from public.eventos e where e.id = ausencias_justificadas.evento_id)
);

create policy ausencias_registrar on public.ausencias_justificadas
for insert to authenticated
with check (
  registrado_por = (select auth.uid())
  and public.pode_gerenciar_evento(evento_id)
);

create policy ausencias_remover on public.ausencias_justificadas
for delete to authenticated
using (public.pode_gerenciar_evento(evento_id));
