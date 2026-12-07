-- REABRIR EVENTO: permite alterar a data e o horário de um evento.
--
-- Caso de uso: o evento era das 8:00 às 8:20, acabou e não deu tempo de
-- registrar todo mundo. Reabrindo com um novo horário de término, o
-- scanner e o check-in voltam a aceitar presenças.
--
-- Quem pode: admin, quem criou o evento, ou responsável do mesmo setor do
-- evento. A função só mexe em data, hora de início, hora de término e
-- status; título, tipo, código e os demais campos não mudam.

create or replace function public.reabrir_evento(
  p_evento_id uuid,
  p_data date,
  p_hora_inicio time,
  p_hora_fim time
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := auth.uid();
  v_papel text;
  v_setor text;
  v_dono uuid;
  v_setor_evento text;
begin
  if v_usuario is null then
    raise exception 'Faça login para alterar o evento.' using errcode = '42501';
  end if;

  if p_data is null or p_hora_inicio is null or p_hora_fim is null then
    raise exception 'Informe a data, a hora de início e a hora de término.'
      using errcode = '22023';
  end if;

  if p_hora_fim <= p_hora_inicio then
    raise exception 'A hora de término precisa ser depois da hora de início.'
      using errcode = '22023';
  end if;

  select lower(trim(p.role)), upper(trim(coalesce(p.setor, '')))
  into v_papel, v_setor
  from public.perfis p
  where p.id = v_usuario;

  select e.usuario_id, upper(trim(coalesce(e.setor, '')))
  into v_dono, v_setor_evento
  from public.eventos e
  where e.id = p_evento_id;

  if not found then
    raise exception 'Evento não encontrado.' using errcode = 'P0002';
  end if;

  if not (
    coalesce(v_papel, '') = 'admin'
    or v_dono = v_usuario
    or (
      coalesce(v_papel, '') = 'responsavel'
      and coalesce(v_setor, '') <> ''
      and v_setor = v_setor_evento
    )
  ) then
    raise exception 'Você não tem permissão para alterar este evento.'
      using errcode = '42501';
  end if;

  update public.eventos e
  set data = p_data,
      hora_inicio = p_hora_inicio,
      hora_fim = p_hora_fim,
      status = 'Aberto'
  where e.id = p_evento_id;
end;
$$;

revoke execute on function public.reabrir_evento(uuid, date, time, time) from public, anon;
grant execute on function public.reabrir_evento(uuid, date, time, time) to authenticated;
