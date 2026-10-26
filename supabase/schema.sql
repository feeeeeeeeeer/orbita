-- Ejecuta esto en Supabase → SQL Editor → New query → Run.
-- Se puede volver a ejecutar entero: así se actualiza una base de datos que ya existía.
-- Cada usuario tiene sus propias recetas, su calendario, su lista y sus archivos: nadie ve lo de otro.

-- ---------- Recetas ----------
create table if not exists public.recetas (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  creado       timestamptz not null default now(),
  titulo       text not null,
  descripcion  text not null default '',
  momento      text not null check (momento in ('desayuno', 'comida', 'merienda', 'cena')),
  tipo         text not null check (tipo in ('sana', 'gocheo')),
  tiempo_min   int check (tiempo_min > 0),
  raciones     int check (raciones > 0),
  ingredientes jsonb not null default '[]',
  pasos        jsonb not null default '[]',
  foto_url     text not null default '',
  video_url    text not null default '',
  autor_video  text not null default ''
);
-- Añadidas después; si la tabla ya existía, se crean aquí.
alter table public.recetas
  add column if not exists etiquetas     jsonb not null default '[]', -- ["pollo", "airfryer"]
  add column if not exists notas         text  not null default '',   -- mis notas al cocinarla
  add column if not exists fuente_texto  text  not null default '',   -- descripción original del vídeo o la web
  add column if not exists video_archivo text  not null default '';   -- ruta del vídeo subido en el bucket "videos"
create index if not exists recetas_usuario on public.recetas (user_id, creado desc);

-- ---------- Calendario: comidas planificadas o ya hechas ----------
create table if not exists public.comidas (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  fecha      date not null,
  momento    text not null check (momento in ('desayuno', 'comida', 'merienda', 'cena')),
  receta_id  uuid not null references public.recetas on delete cascade,
  hecha      boolean not null default false,
  creado     timestamptz not null default now()
);
create index if not exists comidas_usuario_fecha on public.comidas (user_id, fecha);

-- ---------- Lista de la compra: una fila por usuario, igual en el móvil y en el ordenador ----------
create table if not exists public.lista_compra (
  user_id  uuid primary key default auth.uid() references auth.users on delete cascade,
  extras   jsonb not null default '[]', -- ids de recetas añadidas sueltas
  marcados jsonb not null default '{}', -- { "AAAA-MM-DD" (lunes de la semana): [lo ya tachado] }
  personas int   not null default 0 check (personas >= 0) -- 0 = cantidades tal cual vienen en cada receta
);

-- ---------- Seguridad: cada fila solo es visible y editable por su dueño ----------
alter table public.recetas enable row level security;
alter table public.comidas enable row level security;
alter table public.lista_compra enable row level security;

drop policy if exists "cada uno sus recetas" on public.recetas;
create policy "cada uno sus recetas" on public.recetas
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "cada uno su calendario" on public.comidas;
create policy "cada uno su calendario" on public.comidas
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "cada uno su lista" on public.lista_compra;
create policy "cada uno su lista" on public.lista_compra
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Fotos ----------
-- Bucket público para poder mostrar las fotos con un enlace normal. Cada usuario sube a una
-- carpeta con su id, y solo puede subir o borrar dentro de ella.
insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', true)
on conflict (id) do nothing;

drop policy if exists "subir fotos a tu carpeta" on storage.objects;
create policy "subir fotos a tu carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "borrar fotos de tu carpeta" on storage.objects;
create policy "borrar fotos de tu carpeta" on storage.objects
  for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Vídeos ----------
-- Privado: los vídeos que subo para importar se quedan como copia de la receta, por si el
-- original desaparece de TikTok o Instagram. Hasta 50 MB (el máximo por archivo del plan gratis).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 52428800, array['video/*'])
on conflict (id) do nothing;

drop policy if exists "mis videos" on storage.objects;
create policy "mis videos" on storage.objects
  for all to authenticated
  using (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);
