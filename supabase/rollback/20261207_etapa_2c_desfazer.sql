-- DESFAZ a etapa 2c: bucket de selfies volta a ser público.

update storage.buckets
set public = true,
    file_size_limit = null,
    allowed_mime_types = null
where id = 'selfies';

drop policy if exists selfies_leitura_logados on storage.objects;

create policy "Permitir leitura pública wpqb63_0"
  on storage.objects
  for select
  to public
  using (bucket_id = 'selfies');
