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
  add column if not exists video_archivo text  not null default '',   -- ruta del vídeo subido en el bucket "videos"
  add column if not exists kcal          int check (kcal >= 0),       -- por ración, estimadas por la IA o de la web
  add column if not exists proteinas     int check (proteinas >= 0);  -- gramos por ración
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

-- =====================================================================
-- Panel de vida: dinero, día (tareas y hábitos), salud y perfil.
-- =====================================================================

-- ---------- Dinero: lo que cobro y lo que gasto ----------
create table if not exists public.movimientos (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  fecha     date not null default current_date,
  tipo      text not null check (tipo in ('ingreso', 'gasto')),
  importe   numeric(12, 2) not null check (importe > 0),
  categoria text not null default 'otros',
  concepto  text not null default '',
  creado    timestamptz not null default now()
);
create index if not exists movimientos_usuario_fecha on public.movimientos (user_id, fecha);

-- ---------- Tareas: el plan del día (sin fecha = bandeja de entrada) ----------
create table if not exists public.tareas (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  fecha      date,
  hora       text not null default '',          -- 'HH:MM' o vacío
  titulo     text not null,
  hecha      boolean not null default false,
  importante boolean not null default false,    -- «las 3 de hoy»
  creado     timestamptz not null default now()
);
create index if not exists tareas_usuario_fecha on public.tareas (user_id, fecha);

-- ---------- Hábitos y rutinas (mañana, tarde, noche) ----------
create table if not exists public.habitos (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nombre  text not null,
  momento text not null default 'cualquiera' check (momento in ('mañana', 'tarde', 'noche', 'cualquiera')),
  dias    jsonb not null default '[0,1,2,3,4,5,6]', -- días en que toca: 0 = lunes … 6 = domingo
  hechos  jsonb not null default '[]',              -- ["AAAA-MM-DD", …] días cumplidos
  creado  timestamptz not null default now()
);

-- ---------- Un registro por día: pasos, sueño, ánimo y diario ----------
create table if not exists public.dias (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fecha   date not null,
  pasos   int check (pasos >= 0),
  sueno   numeric(3, 1) check (sueno >= 0 and sueno <= 24),
  animo   int check (animo between 1 and 5),
  peso    numeric(5, 1) check (peso > 0),
  nota    text not null default '',
  primary key (user_id, fecha)
);

-- ---------- Entrenos: cada ejercicio hecho ----------
create table if not exists public.entrenos (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  fecha     date not null default current_date,
  ejercicio text not null,
  series    int check (series > 0),
  reps      int check (reps > 0),
  kg        numeric(6, 2) check (kg >= 0),
  minutos   int check (minutos > 0),
  creado    timestamptz not null default now()
);
create index if not exists entrenos_usuario_fecha on public.entrenos (user_id, fecha);

-- ---------- Lo que como (con calorías estimadas por la IA o a mano) ----------
create table if not exists public.ingestas (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  fecha     date not null default current_date,
  momento   text not null check (momento in ('desayuno', 'comida', 'merienda', 'cena')),
  texto     text not null,
  kcal      int check (kcal >= 0),
  proteinas int check (proteinas >= 0),
  receta_id uuid references public.recetas on delete set null,
  creado    timestamptz not null default now()
);
create index if not exists ingestas_usuario_fecha on public.ingestas (user_id, fecha);

-- ---------- Perfil: datos físicos, objetivos y la rutina que genera la IA ----------
create table if not exists public.perfil (
  user_id        uuid primary key default auth.uid() references auth.users on delete cascade,
  nombre         text not null default '',
  altura         int check (altura between 100 and 250),     -- cm
  peso           numeric(5, 1) check (peso between 30 and 300), -- kg
  edad           int check (edad between 12 and 100),
  sexo           text check (sexo in ('hombre', 'mujer')),
  dias_gym       int not null default 3 check (dias_gym between 0 and 7),
  minutos        int not null default 60 check (minutos between 15 and 180),
  objetivo       text not null default 'mantener',
  nivel          text not null default 'principiante',
  material       text not null default 'gimnasio',
  notas          text not null default '',               -- lesiones, preferencias…
  objetivo_pasos int not null default 10000 check (objetivo_pasos > 0),
  presupuesto    numeric(12, 2) check (presupuesto > 0),  -- gasto máximo al mes
  rutina         jsonb                                     -- la última rutina generada
);

-- Gastos e ingresos fijos (alquiler, nómina, suscripciones): se apuntan solos cada mes el día que toca.
create table if not exists public.recurrentes (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  tipo      text not null check (tipo in ('ingreso', 'gasto')),
  importe   numeric(12, 2) not null check (importe > 0),
  categoria text not null default 'otros',
  concepto  text not null default '',
  dia       int  not null check (dia between 1 and 31), -- en meses más cortos, el último día
  ultimo    text not null,                              -- 'AAAA-MM': último mes ya apuntado
  creado    timestamptz not null default now()
);

-- Cuentas del banco: cada una con el saldo que tenía a una fecha. Lo apuntado sin cuenta es de la primera.
create table if not exists public.cuentas (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  nombre        text not null,
  saldo_inicial numeric(12, 2) not null default 0,   -- puede ser negativo (descubierto)
  desde         date not null default current_date,  -- el saldo incluye todo lo de ese día
  creado        timestamptz not null default now()
);
-- Presupuesto por categoría: { "ocio": 150, … } euros al mes.
alter table public.perfil add column if not exists presupuestos jsonb not null default '{}';

-- Huchas: dinero apartado para un objetivo (viaje, colchón…), con fecha opcional para llegar.
create table if not exists public.huchas (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  nombre   text not null,
  objetivo numeric(12, 2) not null check (objetivo > 0),
  apartado numeric(12, 2) not null default 0 check (apartado >= 0),
  fecha    date,
  creado   timestamptz not null default now()
);
-- Metas: algo grande («correr una media maratón») que junta tareas, hábitos y una hucha.
create table if not exists public.metas (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  nombre   text not null,
  fecha    date,
  hucha_id uuid references public.huchas on delete set null,
  creado   timestamptz not null default now()
);
alter table public.tareas  add column if not exists meta_id uuid references public.metas on delete set null;
alter table public.habitos add column if not exists meta_id uuid references public.metas on delete set null;
-- Tareas que se repiten: al completarla se crea la siguiente.
alter table public.tareas  add column if not exists repetir text check (repetir in ('semana', 'mes', 'trimestre'));

-- Peso al que quieres llegar (línea en el gráfico de peso).
alter table public.perfil add column if not exists peso_objetivo numeric(5, 1) check (peso_objetivo > 0);

-- Despensa: lo que tienes en casa. No sale en la lista de la compra y sirve para «con lo que tengo».
alter table public.lista_compra add column if not exists despensa jsonb not null default '[]';

-- Al borrar una cuenta sus movimientos no se pierden: pasan a la primera cuenta.
alter table public.movimientos add column if not exists cuenta_id uuid references public.cuentas on delete set null;
alter table public.recurrentes add column if not exists cuenta_id uuid references public.cuentas on delete set null;

-- ---------- Seguridad: cada fila solo es visible y editable por su dueño ----------
do $$
declare t text;
begin
  foreach t in array array['movimientos', 'tareas', 'habitos', 'dias', 'entrenos', 'ingestas', 'perfil', 'recurrentes', 'cuentas', 'huchas', 'metas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "cada uno lo suyo" on public.%I', t);
    execute format('create policy "cada uno lo suyo" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- ---------- Permisos de la API ----------
-- Los proyectos nuevos de Supabase ya no dan acceso automático a las tablas desde la API: hay que
-- concederlo. RLS (arriba) sigue decidiendo qué filas ve cada uno; anon (sin sesión) no entra.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
