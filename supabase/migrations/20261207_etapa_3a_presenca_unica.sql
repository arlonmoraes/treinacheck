-- ETAPA 3a: uma presença por pessoa em cada evento.
--
-- Quem é "a mesma pessoa" no evento:
--   - com matrícula: mesma matrícula
--   - sem matrícula (terceiros): mesmo nome e mesma empresa
--     (sem diferenciar maiúsculas, espaços nas pontas ou espaços repetidos)
--
-- O bloqueio fica no banco porque é o único ponto por onde passam tanto o
-- check-in público quanto o scanner.

-- 1) Guarda as presenças repetidas que já existem antes de removê-las.
--    Fica a mais antiga de cada pessoa (se só uma tiver selfie, fica ela).
create table if not exists public.presencas_duplicadas_removidas (
  like public.presencas,
  removida_em timestamptz not null default now()
);

alter table public.presencas_duplicadas_removidas enable row level security;
revoke all on public.presencas_duplicadas_removidas from anon, authenticated;

with repetidas as (
  select id
  from (
    select id,
      row_number() over (
        partition by evento_id,
          case
            when nullif(trim(matricula), '') is not null
              then 'M:' || trim(matricula)
            else 'N:' || upper(trim(regexp_replace(nome, '\s+', ' ', 'g')))
                 || '|' || upper(trim(coalesce(empresa, '')))
          end
        order by (foto_url is null), data_hora, id
      ) as posicao
    from public.presencas
  ) x
  where posicao > 1
),
removidas as (
  delete from public.presencas
  where id in (select id from repetidas)
  returning *
)
insert into public.presencas_duplicadas_removidas
select removidas.*, now() from removidas;

-- 2) Bloqueios
create unique index if not exists presencas_unica_por_matricula
  on public.presencas (evento_id, (trim(matricula)))
  where nullif(trim(matricula), '') is not null;

create unique index if not exists presencas_unica_por_nome_empresa
  on public.presencas (
    evento_id,
    (upper(trim(regexp_replace(nome, '\s+', ' ', 'g')))),
    (upper(trim(coalesce(empresa, ''))))
  )
  where nullif(trim(matricula), '') is null;

-- 3) Índice por evento: quase toda consulta de presenças filtra por ele
create index if not exists presencas_evento_id_idx
  on public.presencas (evento_id);
