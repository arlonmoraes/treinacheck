-- RESUMO DO DASHBOARD calculado no banco
--
-- Antes: o Dashboard baixava TODAS as presenças de todos os eventos
-- visíveis (página por página) e somava no navegador, e fazia isso de novo
-- a cada presença registrada em qualquer evento. Com ~4.400 presenças no
-- primeiro mês, isso cresce rápido e deixa o painel lento.
--
-- Depois: a função resumo_dashboard() devolve só os números prontos
-- (totais, gráfico dos últimos 7 dias, ranking e as 8 últimas entradas).
--
-- SECURITY INVOKER: roda com as permissões de quem chamou, então as
-- regras de acesso (RLS) de eventos e presenças continuam valendo; cada
-- pessoa vê os números só do que já enxerga hoje.
--
-- Pode aplicar antes do código novo: o código antigo não usa a função.
-- Para desfazer: supabase/rollback/20261210_resumo_dashboard_desfazer.sql

create or replace function public.resumo_dashboard()
returns json
language sql
stable
security invoker
set search_path = ''
as $$
  with
  agora as (
    select (now() at time zone 'America/Sao_Paulo') as ts,
           (now() at time zone 'America/Sao_Paulo')::date as hoje
  ),
  ev as (
    select e.id, e.tipo, e.status, e.data, e.hora_inicio, e.hora_fim
    from public.eventos e
  ),
  pr as (
    select p.id, p.nome, p.empresa, p.data_hora, p.foto_url,
           (p.data_hora at time zone 'America/Sao_Paulo')::date as dia
    from public.presencas p
  ),
  dias as (
    select (a.hoje - g)::date as dia
    from agora a, generate_series(6, 0, -1) as g
  )
  select json_build_object(
    'total_eventos', (select count(*) from ev),
    'eventos_abertos', (
      select count(*)
      from ev, agora a
      where upper(trim(coalesce(ev.status, ''))) <> 'ENCERRADO'
        and (
          ev.data is null or ev.hora_inicio is null or ev.hora_fim is null
          or a.ts between ev.data + ev.hora_inicio and ev.data + ev.hora_fim
        )
    ),
    'por_tipo', json_build_object(
      'DDS', (select count(*) from ev where tipo = 'DDS'),
      'DDQ', (select count(*) from ev where tipo = 'DDQ'),
      'Treinamento', (select count(*) from ev where tipo = 'Treinamento'),
      'Ginástica Laboral', (select count(*) from ev where tipo = 'Ginástica Laboral')
    ),
    'total_presencas', (select count(*) from pr),
    'presencas_hoje', (select count(*) from pr, agora a where pr.dia = a.hoje),
    'ultimos_7_dias', (
      select json_agg(json_build_object('dia', d.dia, 'total', (
        select count(*) from pr where pr.dia = d.dia
      )) order by d.dia)
      from dias d
    ),
    'ranking', (
      select coalesce(json_agg(r), '[]'::json)
      from (
        select pr.nome, count(*) as total
        from pr
        group by pr.nome
        order by count(*) desc, pr.nome
        limit 10
      ) r
    ),
    'ultimas', (
      select coalesce(json_agg(u), '[]'::json)
      from (
        select pr.id, pr.nome, pr.empresa, pr.data_hora, pr.foto_url
        from pr
        order by pr.data_hora desc nulls last, pr.id
        limit 8
      ) u
    )
  );
$$;

revoke all on function public.resumo_dashboard() from public, anon;
grant execute on function public.resumo_dashboard() to authenticated;
