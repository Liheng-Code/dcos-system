-- Optional project photos (up to 5), shown as a slideshow on the Projects card view.
--
-- The images live in a private bucket under <project id>/<file>; projects.cover_photo_paths lists them in show order.
-- The app shrinks every photo to a small JPEG before it uploads, so the bucket takes JPEG only.
-- Access matches the projects table: any signed-in user can view and update projects, so they can also view and
-- change the photos. The first folder must be an existing project.
-- Additive: one column with a default, one bucket and its policies.

alter table public.projects add column if not exists cover_photo_paths text[] not null default '{}'
  constraint projects_cover_photo_paths_max check (cardinality(cover_photo_paths) <= 5);
comment on column public.projects.cover_photo_paths is 'Optional project photos, first one first: object paths in the project-photos bucket';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-photos', 'project-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "project-photos read" on storage.objects;
create policy "project-photos read" on storage.objects for select to authenticated
  using (bucket_id = 'project-photos');

drop policy if exists "project-photos insert" on storage.objects;
create policy "project-photos insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'project-photos'
    and exists (select 1 from public.projects p where p.id::text = (storage.foldername(objects.name))[1])
  );

drop policy if exists "project-photos delete" on storage.objects;
create policy "project-photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-photos');
