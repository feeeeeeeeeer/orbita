# Órbita 🪐

Mi página de vida: **dinero, día (tareas, hábitos y rutinas), salud (pasos, comidas y entreno), recetario** y **Jarvis**, un asistente con voz que lo conoce todo y actúa por mí. Empezó siendo mi recetario personal. Guardo las recetas que veo en **TikTok, Instagram, YouTube o cualquier web**: las comparto con Órbita desde la propia app, la IA saca los ingredientes y los pasos, y quedan clasificadas por **desayuno, comida, merienda y cena**, por **sana o gocheo** y con etiquetas. Desde ahí planifico la semana y saco la lista de la compra.

El diseño está inspirado en las páginas de producto de Apple: tipografía grande, mucho espacio, barra de navegación translúcida y estanterías con scroll horizontal. Funciona en móvil, tablet y ordenador, y tiene modo oscuro.

## Panel de vida

- **Hoy** (`#/`): saludo, «las 3 de hoy» (tareas marcadas con ★), agenda, hábitos del día, dinero del mes con presupuesto, pasos y calorías, lo que hay en la mesa según la semana de cocina, ánimo, sueño, peso y un diario.
- **Dinero** (`#/dinero`), en cuatro pestañas (Resumen, Movimientos con **buscador** en todos los meses, Cuentas y huchas, Importar) y con **presupuesto por categoría**: **cuentas** (una ventana por banco o tarjeta, o «Todas» juntas) con su **saldo**, que parte de lo que tienes hoy y se calcula solo, **transferencias** entre ellas (cambian los saldos, no cuentan como gasto ni ingreso: es la categoría «transferencia») y **huchas** para apartar dinero con objetivo y fecha; apuntas ingresos y gastos con categoría, y los **fijos** (alquiler, nómina, suscripciones) se apuntan solos cada mes. **Importar extracto**: subes el CSV, Excel o PDF del banco, la IA saca los movimientos y les pone categoría, lo ya apuntado no se repite y las categorías que corrijas (al importar o en la lista de movimientos) se recuerdan. Jarvis sabe el saldo de cada cuenta y apunta en la que le digas. Ves ingresos, gastos, ahorro neto y tasa de ahorro del mes, **tu próximo mes** (los fijos que vienen y lo que queda libre), los **gastos hormiga** (lo pequeño que se repite, a un año), los cobros que **han subido**, **¿y si lo recortas?** (marca y te dice cuánto ahorrarías al año), los gráficos de **ingresos y gastos** y de **ahorro neto mensual** de los últimos 6 meses, los gastos por categoría y un presupuesto mensual.
- **Día** (`#/dia`): plan del día con horas, bandeja de «algún día», pendientes de días anteriores (un botón los pasa a hoy) y **hábitos agrupados en rutinas** (mañana, tarde, noche) con días de la semana, rachas, % de cumplimiento y un mapa de calor de 12 semanas.
- **Salud** (`#/salud`): pasos con objetivo y gráfico de 14 días, sueño y peso (con su gráfico de los últimos 6 meses); **comidas con calorías y proteína calculadas por la IA** (o apuntar con un toque lo planificado en la semana); entreno con ejercicios, series, reps y kilos.
- **Mi rutina**: con tu altura, peso, edad, días de gimnasio, minutos, objetivo, nivel, material y lesiones calcula tus kcal y proteína (Mifflin-St Jeor) y la IA diseña una **rutina por días**. Desde «Entreno» la sigues ejercicio a ejercicio y ves lo que levantaste la última vez.
- **Jarvis** (`#/jarvis`, el botón azul o Ctrl/⌘ + J): chat con **voz** (dictado y lectura en voz alta, en navegadores que lo soportan). Le llega un resumen de todos tus datos y puede **apuntar gastos e ingresos, crear y completar tareas, crear y marcar hábitos, apuntar pasos, comidas y ejercicios, planificar recetas y llevarte a una página**. También responde «¿cómo voy de dinero?», «organízame el día» o «¿qué ceno?». Puedes pegarle un extracto del banco y que apunte los movimientos.
- **Cocina** (`#/cocina`): el recetario de siempre, con su submenú (Recetas, Semana, Lista, Añadir). La lista de la compra tiene **despensa** («En casa»: lo que ya tienes no sale en la lista y sirve para «Qué cocino con lo que tengo») y **He pagado la compra**, que la apunta en Dinero como súper.
- **Revisión de la semana** (`#/revision`, enlace en Hoy): gastos frente a la semana anterior, hábitos, pasos, peso, entrenos, tareas y comidas cocinadas, y un comentario de Jarvis si se lo pides.
- **Búsqueda global** (la lupa o Ctrl/⌘ + K): recetas, tareas, hábitos, metas, movimientos y páginas desde cualquier sitio.
- **Día**, además: **tareas que se repiten** (cada semana, mes o 3 meses: al completarla se crea la siguiente) y **metas** que juntan tareas, hábitos y una hucha con su progreso. **Salud**, además: **progreso del entreno** (kilos máximos por ejercicio y aviso de récord) y el peso con su **media de 7 días** y tu **peso objetivo**.

Jarvis no escribe nada por su cuenta en el servidor: la IA solo **propone** acciones, el navegador las valida una a una (`limpiarAccion` en `js/calculos.js`: tipos, rangos, fechas e ids) y las guarda con tu sesión, como si lo hicieras a mano. La conversación se queda en el navegador.

## Qué hace el recetario

- **Compartir con Órbita**: en Android, instalada, un enlace o el propio vídeo desde la galería (se abre Órbita e importa solo); en iPhone, con el Atajo «Órbita», que coge el vídeo que acabas de guardar de TikTok y guarda la receta sin abrir nada.
- **Importar con IA** desde:
  - **TikTok**: desde 2026 TikTok no deja leer la descripción desde fuera, así que se importa **del vídeo**: en TikTok, *Compartir → Guardar vídeo* y elígelo en Órbita (o compártelo desde la galería en Android). Si pegas solo el enlace, Órbita te lo pide y lo guarda junto a la receta.
  - **YouTube**: Gemini ve el vídeo entero desde el enlace.
  - **Webs de recetas**: lee la receta estructurada (schema.org) que llevan casi todas. Si la web está en español, la guarda **tal cual, sin gastar IA**, y te pide revisar el momento, el tipo y las etiquetas.
  - **Una foto**: una captura, la página de un libro o una receta escrita a mano.
  - **Instagram**: lee la descripción del post cuando Instagram lo deja.
  - **Un vídeo subido** (hasta 50 MB): Gemini lo ve y lo escucha, y el vídeo **se queda guardado con la receta** por si el original desaparece.
- **Sin duplicados**: si el enlace ya está guardado, avisa (también con enlaces cortos o con `?utm…`).
- **Recetario**: ingredientes que se van tachando, pasos, el vídeo (el guardado o el original), raciones que recalculan las cantidades, **mis notas** y el **texto original** de la publicación.
- **Por probar / Probadas**: una receta pasa a probada cuando la marcas como hecha. Hay una estantería «Por probar» en el inicio y un filtro en Recetas.
- **Calorías y proteína por ración**: las estima la IA al importar (o las trae la web). Apuntar una comida planificada en Salud ya no gasta IA.
- **Con lo que tengo**: en Recetas, escribe lo que hay en la nevera («pollo, arroz, tomate») y salen primero las recetas que más lo usan, con lo que te falta.
- **Etiquetas** (pollo, airfryer, táper…): la IA las propone reutilizando las que ya uso. Se filtran con un toque y el buscador encuentra por nombre, ingrediente, etiqueta o `@autor`.
- **Modo cocina**: la pantalla no se apaga, la letra se hace grande y cada paso se tacha al tocarlo.
- **Semana**: planificas desayuno, comida, merienda y cena; marcas lo que has cocinado; *Rellenar huecos* propone comidas y cenas empezando por lo que hace más tiempo que no haces.
- **Lista de la compra**: junta los ingredientes de lo planificado y de las recetas que añadas, suma los repetidos (`200 g de arroz` + `0,1 kg de arroz` → `300 g de arroz`), escala a las personas que elijas y se copia para WhatsApp. Se guarda en la nube: lo que tachas en el súper con el móvil también aparece tachado en el ordenador.
- **Sin conexión**: la app y las últimas recetas que has abierto se ven aunque no haya red.
- **Copia de seguridad**: en Recetas, «Descargar copia de seguridad» baja un JSON con todo (recetas, calendario, lista, dinero, día y salud) y «Restaurar copia» lo vuelve a cargar.
- **Privada**: solo entra mi cuenta. No hay registro.

## Tecnologías

| Parte | Qué uso | Por qué |
|---|---|---|
| Frontend | HTML, CSS y JavaScript nativos (módulos ES) | Sin frameworks ni build: se entiende todo el código |
| Datos, cuenta, fotos y vídeos | [Supabase](https://supabase.com) (Postgres + Auth + Storage) | Capa gratuita, se usa desde el navegador y la seguridad va en la base de datos (RLS) |
| IA | [Gemini API](https://aistudio.google.com) (Flash y Flash-Lite) y, de reserva, [Groq](https://console.groq.com) | Capas gratuitas. Gemini entiende vídeo e imágenes; Groq toma el relevo en lo que es solo texto si Gemini se queda sin cuota |
| Servidor | Funciones serverless en [Vercel](https://vercel.com) (`api/`) | La clave de la IA no puede estar en el navegador |

## Cómo funciona la importación

1. Comparto el vídeo con Órbita, o pego un enlace, subo un vídeo o pego un texto (o varias cosas a la vez).
2. Si hay vídeo, el navegador lo sube a Supabase Storage (bucket privado `videos`). Vercel no acepta peticiones de más de 4,5 MB, así que a la función solo le llega la ruta.
3. `api/importar.js` reúne todo lo que puede del enlace:
   - YouTube: endpoint oficial **oEmbed** (título, autor, miniatura). TikTok: también se consulta, pero hoy solo devuelve el reproductor; el autor sale del propio enlace.
   - Webs e Instagram: etiquetas **Open Graph** y la receta **schema.org (JSON-LD)**. Si la web no la tiene, coge el texto visible de la página.
   - Vídeo subido: lo descarga del bucket con mi sesión y lo pasa a la **API de archivos de Gemini**. Al terminar lo borra de Gemini.
4. Se lo envía todo a Gemini con un esquema JSON fijo (título, momento, sana/gocheo, etiquetas, ingredientes, pasos, kcal…). Si un modelo está saturado o sin cuota, prueba el otro; si Gemini falla del todo y no hay vídeo ni foto, lo pide a Groq. Una web en español con receta estructurada se salta este paso.
5. El formulario se rellena solo, reviso y guardo. Con la receta se guardan también el texto original y el vídeo subido.

**Limitaciones:** no descargo vídeos de TikTok ni de Instagram ni leo sus páginas saltándome sus bloqueos: va contra sus condiciones y es frágil. Por eso el camino para ellos es subir el vídeo guardado en el móvil. A los enlaces de TikTok e Instagram se les quitan los parámetros de seguimiento (`?_r=…`, `?igsh=…`).

## Estructura

```
index.html            Página única (router por hash: #/, #/dinero, #/dia, #/salud, #/revision, #/jarvis, #/cocina, #/explorar, #/semana, #/lista, #/receta/:id, #/nueva)
css/styles.css        Todo el diseño
js/app.js             Vistas del recetario y navegación
js/vida.js            Panel de vida: Hoy (y reexporta Dinero, Día y Salud)
js/vida-comun.js      Lo que comparten: pintar, gráficos, tareas y hábitos
js/dinero.js          Dinero: cuentas, movimientos, fijos, huchas, presupuestos, extractos
js/dia.js             Día: tareas, bandeja, metas, hábitos y rutinas
js/salud.js           Salud: pasos, peso, comidas, entreno y rutina
js/revision.js        Revisión de la semana
js/buscar.js          Búsqueda global (Ctrl/⌘ + K)
js/jarvis-nucleo.js   Lo que sabe Jarvis y cómo aplica sus acciones (web y Telegram) y el resumen de buenos días
js/jarvis.js          Jarvis: chat, voz, contexto que se le envía y ejecución de sus acciones
js/calculos.js        Cálculos sin red: resúmenes de dinero, rachas, calorías y validación de acciones
js/util.js            Utilidades compartidas (escapar HTML, fechas, euros)
js/store.js           Datos en Supabase, con copia en el navegador para usarla sin conexión
js/lista.js           Junta, suma y escala ingredientes (lista de la compra y raciones)
js/enlaces.js         Reproductor embebido, detección de duplicados y enlaces compartidos
js/config.js          URL y clave pública de Supabase
manifest.webmanifest  Nombre, iconos, accesos directos y "compartir con Órbita"
sw.js                 Service worker: guarda la app para abrirla sin conexión
api/ia.js             Función serverless: Jarvis, rutina de gimnasio y calorías con IA
api/importar.js       Función serverless: enlace / vídeo / texto → receta con IA
api/atajo.js          Atajo de iPhone: sube el vídeo a Supabase e importa y guarda la receta sin abrir la web
api/ping.js           Lo llama un cron cada día: que Supabase no pause el proyecto, y el resumen, los avisos y la copia por Telegram
api/telegram.js       Bot de Telegram: Jarvis por chat
vercel.json           Tiempo máximo de la importación (300 s) y el cron
supabase/schema.sql   Tablas, políticas de seguridad y buckets de fotos y vídeos
test/                 Pruebas (npm test)
scripts/probar-pantallas.mjs  Recorre las páginas en Chrome y falla si alguna da error (npm run test:pantallas)
dev.js                Servidor local sin dependencias (npm run dev)
```

## Puesta en marcha

### 1. Supabase

1. Crea un proyecto en https://supabase.com (plan gratuito).
2. **SQL Editor → New query**: pega `supabase/schema.sql` y pulsa *Run*. Se puede volver a ejecutar: si ya tenías la base de datos, añade lo nuevo sin tocar lo que hay (así se crean las tablas del panel de vida: `movimientos`, `tareas`, `habitos`, `dias`, `entrenos`, `ingestas`, `perfil`, `recurrentes`, `cuentas`, `huchas` y `metas`, y las columnas nuevas de tareas, hábitos, perfil y lista).
3. **Authentication → Users → Add user**: crea tu usuario con correo y contraseña (si ya lo tienes, sáltatelo).
4. **Authentication → Sign In / Providers**: desactiva **Allow new users to sign up**. Así nadie más puede crearse una cuenta.
5. **Project Settings → API**: copia *Project URL* y *anon public key* en `js/config.js` y en `.env`.

La clave *anon* es pública por diseño. Lo que protege los datos son las políticas RLS: cada fila lleva el `user_id` de su dueño y la base de datos solo deja verla y cambiarla a ese usuario.

### 2. Claves y arranque en local

Necesitas Node 20.12 o superior (`node -v`).

1. Crea una clave gratis de Gemini en https://aistudio.google.com/apikey y otra de Groq en https://console.groq.com/keys (la de Groq es la reserva cuando Gemini se queda sin cuota; con una de las dos ya funciona).
2. Copia `.env.example` como `.env` y rellena `GEMINI_API_KEY`, `GROQ_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `ALLOWED_EMAILS` (tu correo).

```bash
npm run dev     # http://localhost:3000
npm test        # pruebas del lector de webs, los enlaces, la lista de la compra y los cálculos del panel
```

### 3. Vercel

En **Project Settings → Environment Variables** pon las mismas variables del `.env` (también las tres del atajo si lo usas). `vercel.json` ya configura el cron diario de `/api/ping` y los 300 s de la importación de vídeos.

## Instalarla en el móvil y compartir recetas

El navegador solo deja instalar webs servidas por **https**, así que en el móvil se instala desde la versión publicada en Vercel:

- **Android (Chrome)**: menú ⋮ → *Instalar aplicación*. Después: en TikTok, *Compartir → Guardar vídeo* y, desde la galería, *Compartir → Órbita*: importa el vídeo y la receta sola. También puedes compartir enlaces de YouTube o de webs directamente.
- **iPhone (Safari)**: botón Compartir → *Añadir a pantalla de inicio*. Safari no deja que una web aparezca en el menú Compartir, así que se usa el **Atajo «Órbita»** (abajo).

### Atajo «Órbita» para iPhone

Uso: en TikTok, *Guardar vídeo* y después *Compartir → Órbita*. El atajo coge el vídeo que acabas de guardar, lo sube a tu Supabase, la IA saca la receta y **se guarda sola**; te llega una notificación con el título. Si el enlace ya lo tenías, te avisa y no gasta IA. También sirve con enlaces de YouTube o de webs (sin guardar nada).

Necesita en Vercel (y en `.env` para probar en local) `SUPABASE_SERVICE_ROLE_KEY`, `ATAJO_USER_ID` y `ATAJO_TOKEN` (ver `.env.example`). Cómo funciona por dentro: `api/atajo.js`.

Móntalo en la app **Atajos** → **+** (cambia `TU-WEB` por tu dominio de Vercel y `TU_TOKEN` por el de `ATAJO_TOKEN`):

1. Toca el icono **ⓘ** (ajustes del atajo) → activa **Mostrar en hoja de compartir** y en *Tipos* deja solo **URL** y **Texto**. Ponle de nombre **Órbita**.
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

### Atajo «Pasos a Órbita» (pasos automáticos desde Salud)

Usa el mismo `ATAJO_TOKEN`. En **Atajos → Automatización → +**, *Hora del día* (por ejemplo, 23:30, *Ejecutar inmediatamente*):

1. **Buscar muestras de salud**: *Tipo* **Pasos**, *Fecha de inicio* **es hoy**.
2. **Calcular estadísticas** → **Suma** de *Muestras de salud*.
3. **Obtener contenido de URL** `https://TU-WEB.vercel.app/api/atajo` → Método **POST**, *Encabezados* `Authorization` = `Bearer TU_TOKEN`, *Cuerpo* **JSON** con `pasos` = *Resultado del cálculo*.

Los pasos se guardan en el día de hoy (hora de Madrid; cámbiala con `TZ_ATAJO`). También puedes mandar `fecha` (`AAAA-MM-DD`).

## Jarvis en Telegram

Escríbele al bot como a Jarvis: «he gastado 15 € en una comida», «hoy he caminado 12.000 pasos», «añádeme una reunión mañana a las 15h». Lo apunta en la web al momento. Si le pasas el enlace o una foto de una receta, la guarda en el recetario. Para seguir una conversación («¿y mañana?»), responde a su último mensaje.

1. Necesitas las variables del atajo `ATAJO_USER_ID` y `SUPABASE_SERVICE_ROLE_KEY` (ver más arriba).
2. En Telegram habla con **@BotFather** → `/newbot`, elige nombre y copia el token en `TELEGRAM_BOT_TOKEN` (Vercel).
3. Despliega y abre una vez `https://TU-WEB/api/telegram` en el navegador: conecta el bot con la web.
4. Escríbele al bot: te contesta con tu número de chat. Ponlo en `TELEGRAM_CHAT_ID`, vuelve a desplegar y listo. Solo te hará caso a ti.
5. Opcional, **cada mañana**: pon un `CRON_SECRET` (cualquier contraseña larga) en Vercel. El bot te manda el **resumen del día** (tareas, pendientes, hábitos, menú y pasos de ayer) y los avisos de dinero (si ayer te pasaste del presupuesto, total o de una categoría, o te subió un cobro; los lunes, el resumen de la semana; el día 1, lo que toca apartar para cada hucha). Los lunes, además, la **copia de seguridad** como archivo (se restaura desde Recetas → Restaurar copia).

## Ideas para seguir

- Avisos (notificaciones push) de hábitos y tareas con hora.

- Raciones distintas para cada comida del calendario.
- Borrar los vídeos subidos de importaciones que no llegaste a guardar (si el 1 GB gratis de Storage se queda corto).
