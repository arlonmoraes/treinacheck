-- DESFAZ a etapa 2b (parte 1).
-- Atenção: só rode se o app publicado NÃO estiver usando as funções
-- (ou seja, depois de reverter também o commit do código).

drop function if exists public.buscar_evento_checkin(text);
drop function if exists public.buscar_funcionarios_checkin(text);

grant execute on function public.handle_new_user() to public, anon, authenticated;
grant execute on function public.handle_new_user_profile() to public, anon, authenticated;
grant execute on function public.validar_evento_antes_presenca() to public, anon, authenticated;
