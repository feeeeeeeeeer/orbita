# Sartén 🍳

Mi recetario personal. Guardo las recetas que veo en **TikTok, Instagram, YouTube o cualquier web**: las comparto con Sartén desde la propia app, la IA saca los ingredientes y los pasos, y quedan clasificadas por **desayuno, comida, merienda y cena**, por **sana o gocheo** y con etiquetas. Desde ahí planifico la semana y saco la lista de la compra.

El diseño está inspirado en las páginas de producto de Apple: tipografía grande, mucho espacio, barra de navegación translúcida y estanterías con scroll horizontal. Funciona en móvil, tablet y ordenador, y tiene modo oscuro.

## Qué hace

- **Compartir con Sartén**: en Android, instalada, un enlace o el propio vídeo desde la galería (se abre Sartén e importa solo); en iPhone, con el Atajo «Sartén», que coge el vídeo que acabas de guardar de TikTok y guarda la receta sin abrir nada.
- **Importar con IA** desde:
  - **TikTok**: desde 2026 TikTok no deja leer la descripción desde fuera, así que se importa **del vídeo**: en TikTok, *Compartir → Guardar vídeo* y elígelo en Sartén (o compártelo desde la galería en Android). Si pegas solo el enlace, Sartén te lo pide y lo guarda junto a la receta.
  - **YouTube**: Gemini ve el vídeo entero desde el enlace.
  - **Webs de recetas**: lee la receta estructurada (schema.org) que llevan casi todas.
  - **Instagram**: lee la descripción del post cuando Instagram lo deja.
  - **Un vídeo subido** (hasta 50 MB): Gemini lo ve y lo escucha, y el vídeo **se queda guardado con la receta** por si el original desaparece.
- **Sin duplicados**: si el enlace ya está guardado, avisa (también con enlaces cortos o con `?utm…`).
- **Recetario**: ingredientes que se van tachando, pasos, el vídeo (el guardado o el original), raciones que recalculan las cantidades, **mis notas** y el **texto original** de la publicación.
- **Por probar / Probadas**: una receta pasa a probada cuando la marcas como hecha. Hay una estantería «Por probar» en el inicio y un filtro en Recetas.
- **Etiquetas** (pollo, airfryer, táper…): la IA las propone reutilizando las que ya uso. Se filtran con un toque y el buscador encuentra por nombre, ingrediente, etiqueta o `@autor`.
- **Modo cocina**: la pantalla no se apaga, la letra se hace grande y cada paso se tacha al tocarlo.
- **Semana**: planificas desayuno, comida, merienda y cena; marcas lo que has cocinado; *Rellenar huecos* propone comidas y cenas empezando por lo que hace más tiempo que no haces.
- **Lista de la compra**: junta los ingredientes de lo planificado y de las recetas que añadas, suma los repetidos (`200 g de arroz` + `0,1 kg de arroz` → `300 g de arroz`), escala a las personas que elijas y se copia para WhatsApp. Se guarda en la nube: lo que tachas en el súper con el móvil también aparece tachado en el ordenador.
- **Sin conexión**: la app y las últimas recetas que has abierto se ven aunque no haya red.
- **Copia de seguridad**: en Recetas, «Descargar copia de seguridad» baja un JSON con todas las recetas, el calendario y la lista.
- **Privada**: solo entra mi cuenta. No hay registro.

## Tecnologías

| Parte | Qué uso | Por qué |
|---|---|---|
| Frontend | HTML, CSS y JavaScript nativos (módulos ES) | Sin frameworks ni build: se entiende todo el código |
| Datos, cuenta, fotos y vídeos | [Supabase](https://supabase.com) (Postgres + Auth + Storage) | Capa gratuita, se usa desde el navegador y la seguridad va en la base de datos (RLS) |
| IA | [Gemini API](https://aistudio.google.com) (modelo Flash) | Capa gratuita, entiende texto, imágenes y vídeo, y devuelve JSON con esquema |
| Servidor | Funciones serverless en [Vercel](https://vercel.com) (`api/`) | La clave de la IA no puede estar en el navegador |

## Cómo funciona la importación

1. Comparto el vídeo con Sartén, o pego un enlace, subo un vídeo o pego un texto (o varias cosas a la vez).
2. Si hay vídeo, el navegador lo sube a Supabase Storage (bucket privado `videos`). Vercel no acepta peticiones de más de 4,5 MB, así que a la función solo le llega la ruta.
3. `api/importar.js` reúne todo lo que puede del enlace:
   - YouTube: endpoint oficial **oEmbed** (título, autor, miniatura). TikTok: también se consulta, pero hoy solo devuelve el reproductor; el autor sale del propio enlace.
   - Webs e Instagram: etiquetas **Open Graph** y la receta **schema.org (JSON-LD)**. Si la web no la tiene, coge el texto visible de la página.
   - Vídeo subido: lo descarga del bucket con mi sesión y lo pasa a la **API de archivos de Gemini**. Al terminar lo borra de Gemini.
4. Se lo envía todo a Gemini con un esquema JSON fijo (título, momento, sana/gocheo, etiquetas, ingredientes, pasos…). Si Gemini está saturado, reintenta y cambia a un modelo más ligero.
5. El formulario se rellena solo, reviso y guardo. Con la receta se guardan también el texto original y el vídeo subido.

**Limitaciones:** no descargo vídeos de TikTok ni de Instagram ni leo sus páginas saltándome sus bloqueos: va contra sus condiciones y es frágil. Por eso el camino para ellos es subir el vídeo guardado en el móvil. A los enlaces de TikTok e Instagram se les quitan los parámetros de seguimiento (`?_r=…`, `?igsh=…`).

## Estructura

```
index.html            Página única (router por hash: #/, #/explorar, #/semana, #/lista, #/receta/:id, #/nueva)
css/styles.css        Todo el diseño
js/app.js             Vistas y navegación
js/store.js           Datos en Supabase, con copia en el navegador para usarla sin conexión
js/lista.js           Junta, suma y escala ingredientes (lista de la compra y raciones)
js/enlaces.js         Reproductor embebido, detección de duplicados y enlaces compartidos
js/config.js          URL y clave pública de Supabase
manifest.webmanifest  Nombre, iconos, accesos directos y "compartir con Sartén"
sw.js                 Service worker: guarda la app para abrirla sin conexión
api/importar.js       Función serverless: enlace / vídeo / texto → receta con IA
api/atajo.js          Atajo de iPhone: sube el vídeo a Supabase e importa y guarda la receta sin abrir la web
api/ping.js           Lo llama un cron cada día para que Supabase no pause el proyecto
vercel.json           Tiempo máximo de la importación (300 s) y el cron
supabase/schema.sql   Tablas, políticas de seguridad y buckets de fotos y vídeos
test/                 Pruebas (npm test)
dev.js                Servidor local sin dependencias (npm run dev)
```

## Puesta en marcha

### 1. Supabase

1. Crea un proyecto en https://supabase.com (plan gratuito).
2. **SQL Editor → New query**: pega `supabase/schema.sql` y pulsa *Run*. Se puede volver a ejecutar: si ya tenías la base de datos, añade lo nuevo sin tocar lo que hay.
3. **Authentication → Users → Add user**: crea tu usuario con correo y contraseña (si ya lo tienes, sáltatelo).
4. **Authentication → Sign In / Providers**: desactiva **Allow new users to sign up**. Así nadie más puede crearse una cuenta.
5. **Project Settings → API**: copia *Project URL* y *anon public key* en `js/config.js` y en `.env`.

La clave *anon* es pública por diseño. Lo que protege los datos son las políticas RLS: cada fila lleva el `user_id` de su dueño y la base de datos solo deja verla y cambiarla a ese usuario.

### 2. Claves y arranque en local

Necesitas Node 20.12 o superior (`node -v`).

1. Crea una clave gratis de Gemini en https://aistudio.google.com/apikey
2. Copia `.env.example` como `.env` y rellena `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `ALLOWED_EMAILS` (tu correo).

```bash
npm run dev     # http://localhost:3000
npm test        # pruebas del lector de webs, los enlaces y la lista de la compra
```

### 3. Vercel

En **Project Settings → Environment Variables** pon las mismas variables del `.env` (también las tres del atajo si lo usas). `vercel.json` ya configura el cron diario de `/api/ping` y los 300 s de la importación de vídeos.

## Instalarla en el móvil y compartir recetas

El navegador solo deja instalar webs servidas por **https**, así que en el móvil se instala desde la versión publicada en Vercel:

- **Android (Chrome)**: menú ⋮ → *Instalar aplicación*. Después: en TikTok, *Compartir → Guardar vídeo* y, desde la galería, *Compartir → Sartén*: importa el vídeo y la receta sola. También puedes compartir enlaces de YouTube o de webs directamente.
- **iPhone (Safari)**: botón Compartir → *Añadir a pantalla de inicio*. Safari no deja que una web aparezca en el menú Compartir, así que se usa el **Atajo «Sartén»** (abajo).

### Atajo «Sartén» para iPhone

Uso: en TikTok, *Guardar vídeo* y después *Compartir → Sartén*. El atajo coge el vídeo que acabas de guardar, lo sube a tu Supabase, la IA saca la receta y **se guarda sola**; te llega una notificación con el título. Si el enlace ya lo tenías, te avisa y no gasta IA. También sirve con enlaces de YouTube o de webs (sin guardar nada).

Necesita en Vercel (y en `.env` para probar en local) `SUPABASE_SERVICE_ROLE_KEY`, `ATAJO_USER_ID` y `ATAJO_TOKEN` (ver `.env.example`). Cómo funciona por dentro: `api/atajo.js`.

Móntalo en la app **Atajos** → **+** (cambia `TU-WEB` por tu dominio de Vercel y `TU_TOKEN` por el de `ATAJO_TOKEN`):

1. Toca el icono **ⓘ** (ajustes del atajo) → activa **Mostrar en hoja de compartir** y en *Tipos* deja solo **URL** y **Texto**. Ponle de nombre **Sartén**.
2. **Buscar fotos**: añade los filtros *Tipo de contenido multimedia* **es Vídeo** y *Fecha de creación* **está en los últimos 10 minutos**; *Ordenar por* **Fecha de creación**, **Más reciente primero**, *Limitar* **1**.
3. **Si** *Fotos* **tiene algún valor**:
   1. **Obtener contenido de URL** `https://TU-WEB.vercel.app/api/atajo` → *Mostrar más*: Método **GET**, *Encabezados* `Authorization` = `Bearer TU_TOKEN`.
   2. **Obtener valor del diccionario** para la clave `ruta` en *Contenido de la URL* → **Establecer variable** `Ruta`.
   3. **Obtener valor del diccionario** para la clave `subida` en *Contenido de la URL* (el del paso 3.1).
   4. **Obtener contenido de URL** *Valor del diccionario* → Método **PUT**, *Encabezados* `Content-Type` = `video/mp4`, *Cuerpo de la solicitud* **Archivo** = *Fotos*.
4. **Fin de Si**.
5. **Obtener contenido de URL** `https://TU-WEB.vercel.app/api/atajo` → Método **POST**, *Encabezados* `Authorization` = `Bearer TU_TOKEN`, *Cuerpo de la solicitud* **JSON** con `url` = *Entrada del atajo* y `ruta` = variable *Ruta*.
6. **Obtener valor del diccionario** para la clave `mensaje` → **Mostrar notificación** con *Valor del diccionario*.
7. (Opcional) **Obtener valor del diccionario** para `enlace` del paso 5 → **Abrir URL**, para ver la receta al momento.

La primera vez iOS te pedirá permiso para leer Fotos y para conectarse a tu web: acepta «Permitir siempre». La importación tarda entre 20 s y 1 min; puedes seguir usando el móvil, el atajo avisa al terminar.

El service worker pide siempre la versión nueva a la red y solo usa lo guardado si no hay conexión. Así cada despliegue se ve al momento, sin tener que tocar ninguna versión de caché.

## Ideas para seguir

- Raciones distintas para cada comida del calendario.
- Restaurar desde la copia de seguridad (ahora se puede cargar a mano desde el Table Editor de Supabase).
- Borrar los vídeos subidos de importaciones que no llegaste a guardar (si el 1 GB gratis de Storage se queda corto).
