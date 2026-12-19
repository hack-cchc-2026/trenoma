-- Bucket privado "fotos" en Supabase Storage, separado por empresa.
-- Ruta de cada foto: <empresa_id>/<obra_id>/<archivo>.jpg
-- En el Postgres local (sin Supabase) no existe el esquema storage y esto no hace nada.

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'Sin esquema storage: se omite el bucket de fotos';
    return;
  end if;

  insert into storage.buckets (id, name, public)
  values ('fotos', 'fotos', false)
  on conflict (id) do nothing;

  execute $p$
    create policy fotos_leer on storage.objects for select to authenticated
    using (bucket_id = 'fotos' and (storage.foldername(name))[1] = app.empresa_actual()::text)
  $p$;

  execute $p$
    create policy fotos_subir on storage.objects for insert to authenticated
    with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = app.empresa_actual()::text)
  $p$;
end;
$$;
