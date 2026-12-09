-- DESFAZ o check-in pelo banco (parte 2): volta o acesso como era antes.

-- 1) Presenças: INSERT direto liberado também sem login
drop policy if exists presencas_registrar_logados on public.presencas;

create policy presencas_registrar
  on public.presencas
  for insert
  to anon, authenticated
  with check (true);

-- 2) Busca antiga de funcionários (com matrícula)
create or replace function public.buscar_funcionarios_checkin(p_nome text)
returns table (id uuid, nome text, setor text, matricula text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_palavras text[];
begin
  v_palavras := array(
    select w
    from unnest(regexp_split_to_array(trim(coalesce(p_nome, '')), '\s+')) as w
    where w <> ''
  );

  if coalesce(array_length(v_palavras, 1), 0) = 0
     or length(array_to_string(v_palavras, '')) < 2 then
    return;
  end if;

  return query
    select f.id, f.nome, f.setor, f.matricula
    from public.funcionarios f
    where (
      select bool_and(
        f.nome ilike '%' ||
          replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') ||
          '%'
      )
      from unnest(v_palavras) as w
    )
    order by f.nome
    limit 20;
end;
$$;

revoke all on function public.buscar_funcionarios_checkin(text) from public;
grant execute on function public.buscar_funcionarios_checkin(text) to anon, authenticated;

-- 3) Selfies: envio liberado em qualquer pasta do bucket
drop policy if exists selfies_envio_evento_aberto on storage.objects;
drop function if exists public.selfie_pasta_de_evento_aberto(text);

create policy "Permitir upload público wpqb63_0"
  on storage.objects
  for insert
  to public
  with check (bucket_id = 'selfies');
