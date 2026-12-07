-- ETAPA 2c — Selfies privadas
--
-- Antes: bucket "selfies" público; qualquer pessoa via e listava as fotos,
-- e dava para enviar arquivo de qualquer tipo e tamanho.
--
-- Depois:
--   - bucket privado: a foto só abre por link temporário, gerado para
--     quem está logado (dashboard)
--   - envio continua liberado para o check-in público, mas só imagens
--     de até 10 MB
--
-- IMPORTANTE: aplicar só DEPOIS de publicar o código que grava o caminho
-- da selfie e exibe por link temporário (app/lib/selfies.ts).
--
-- Para desfazer: supabase/rollback/20261207_etapa_2c_desfazer.sql

update storage.buckets
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['image/*']
where id = 'selfies';

drop policy if exists "Permitir leitura pública wpqb63_0" on storage.objects;

create policy selfies_leitura_logados
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'selfies');

-- A regra de envio ("Permitir upload público wpqb63_0") continua como está.
