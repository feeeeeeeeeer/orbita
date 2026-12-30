// Función serverless: POST /api/importar  { url?, texto?, video? }
// Convierte en receta cualquiera de estas fuentes (o varias a la vez):
//   - Vídeo de TikTok o YouTube: descripción vía oEmbed (YouTube, además, lo "ve" Gemini entero).
//   - Post de Instagram o cualquier web: etiquetas Open Graph, receta estructurada (schema.org) y texto.
//   - Vídeo subido por el usuario: el navegador lo sube a Supabase Storage (bucket privado "videos")
//     y aquí llega solo la ruta. Vercel no acepta peticiones de más de 4,5 MB, así que el vídeo
//     no puede venir en el cuerpo. Se pasa a la API de archivos de Gemini, que lo ve y lo escucha.
//   - Texto pegado por el usuario.
// Devuelve la receta, el enlace canónico, el texto original y una imagen como data URL para usarla de foto.

import { normalizarTexto } from '../js/util.js';

const GEMINI = 'https://generativelanguage.googleapis.com';
const GROQ = 'https://api.groq.com/openai/v1/chat/completions';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
// Instagram solo enseña la descripción del post a los "previsualizadores" de enlaces.
const UA_PREVIEW = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    es_receta: { type: 'BOOLEAN' },
    titulo: { type: 'STRING' },
    descripcion: { type: 'STRING' },
    momento: { type: 'STRING', enum: ['desayuno', 'comida', 'merienda', 'cena'] },
    tipo: { type: 'STRING', enum: ['sana', 'gocheo'] },
    tiempo_min: { type: 'INTEGER', nullable: true },
    raciones: { type: 'INTEGER', nullable: true },
    ingredientes: { type: 'ARRAY', items: { type: 'STRING' } },
    pasos: { type: 'ARRAY', items: { type: 'STRING' } },
    etiquetas: { type: 'ARRAY', items: { type: 'STRING' } },
    kcal: { type: 'INTEGER', nullable: true },
    proteinas: { type: 'INTEGER', nullable: true },
    nota: { type: 'STRING' },
  },
  required: ['es_receta', 'titulo', 'descripcion', 'momento', 'tipo', 'ingredientes', 'pasos', 'etiquetas', 'kcal', 'proteinas', 'nota'],
};

const PROMPT = `Eres el asistente de un recetario personal en español de España.
Te paso contenido de cocina de una o varias fuentes: la descripción de un vídeo (TikTok, Instagram,
YouTube), el texto de una página web, una receta estructurada sacada de la web, una imagen,
el propio vídeo y/o un texto que ha pegado el usuario. Extrae UNA receta.

Reglas:
- Escribe todo en español de España, con tono natural. Traduce si el original está en otro idioma.
- Si tienes el vídeo, lo que se dice y se ve en él manda sobre la descripción.
- Si hay receta estructurada de la web, es la fuente más fiable: úsala y solo límpiala.
- titulo: nombre corto del plato, sin emojis ni hashtags. descripcion: una frase apetecible.
- ingredientes: uno por elemento, con cantidad si aparece ("200 g de arroz"). No inventes cantidades.
- pasos: frases imperativas y breves, en orden. Sin numerar.
- momento: cuándo se come normalmente este plato en España (desayuno, comida, merienda o cena).
- tipo: "sana" si es equilibrada o ligera; "gocheo" si es frita, muy calórica, muy dulce o un capricho.
- tiempo_min y raciones: solo si se dicen o se deducen con claridad; si no, null.
- etiquetas: de 2 a 4, de una o dos palabras y en minúscula: ingrediente principal (pollo, pasta),
  aparato o técnica (airfryer, horno, sin horno) o tipo de plato (postre, ensalada, táper).
  Si te paso ETIQUETAS QUE YA USO y alguna encaja, escríbela exactamente igual.
  No repitas el momento del día (desayuno, comida…) ni "sana" o "gocheo": ya se guardan aparte.
- kcal y proteinas: estimación para UNA ración (kcal enteras y gramos de proteína), con raciones
  normales en España. Si la web trae la información nutricional, úsala. Si no se puede estimar, null.
- Si las fuentes no traen ingredientes o pasos, puedes proponer los que se ven claramente
  en la imagen o se deducen del título, pero entonces explica en "nota", en una frase dirigida al
  usuario, qué has supuesto y qué debe revisar. Si todo venía en las fuentes, "nota" va vacía.
- Ignora menús, comentarios, publicidad, hashtags, menciones y códigos de descuento de la página.
- es_receta: false si el contenido no es una receta; en ese caso explícalo en "nota".`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  const falta = faltaConfig();
  if (falta) return res.status(500).json({ error: falta });
  if (!(await autorizado(req))) return res.status(401).json({ error: 'Esta cuenta no puede importar recetas.' });

  try {
    const datos = typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {};
    res.status(200).json(await importarReceta(datos, { apikey: process.env.SUPABASE_ANON_KEY, Authorization: req.headers.authorization }));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, codigo: err.codigo });
    console.error(err);
    res.status(502).json({ error: mensajeError(err) });
  }
}

// Hace falta Supabase y al menos una IA: Gemini (lee vídeos e imágenes) o Groq (solo texto).
export function faltaConfig() {
  for (const k of ['SUPABASE_URL', 'SUPABASE_ANON_KEY']) if (!process.env[k]) return `Falta ${k} en las variables de entorno.`;
  if (!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY) return 'Falta GEMINI_API_KEY o GROQ_API_KEY en las variables de entorno.';
  return '';
}

export const mensajeError = err => err.publico ?? `No se ha podido importar. Detalle: ${err.message.slice(0, 300)}`;
// Respuesta esperada que no es un fallo (enlace inválido, no es una receta…): lleva su código HTTP.
const rechazo = (status, message, codigo) => Object.assign(new Error(message), { status, codigo });

// Núcleo de la importación, compartido con el Atajo de iPhone (api/atajo.js). auth son las cabeceras
// con las que se lee el vídeo del bucket: la sesión del usuario o, desde el atajo, la clave de servicio.
export async function importarReceta({ url = '', texto = '', video = '', foto = '', etiquetas = [] }, auth) {
  if (url && !/^https?:\/\//i.test(url)) throw rechazo(400, 'El enlace no es válido.');
  // Ruta dentro del bucket: <id del usuario>/<uuid>.<ext>. Supabase comprueba que la carpeta sea suya.
  if (video && !/^[\w-]+\/[\w-]+\.\w+$/.test(video)) throw rechazo(400, 'El vídeo no es válido.');
  // Foto de la receta (captura, página de un libro…): el navegador la manda reducida, como data URL.
  if (foto && (!/^data:image\/(jpeg|png|webp);base64,/.test(foto) || foto.length > 4_000_000)) throw rechazo(400, 'La foto no es válida.');
  if (!url && !texto && !video && !foto) throw rechazo(400, 'Pega un enlace, sube un vídeo o una foto, o escribe el texto de la receta.');

  const fuenteUrl = url ? await canonica(url) : '';
  const meta = fuenteUrl ? await metadatos(fuenteUrl) : {};
  const imagen = meta.imagen ? await aDataURL(meta.imagen) : null;
  const usadas = [etiquetas].flat().filter(e => typeof e === 'string').slice(0, 200);

  // Web en español con la receta estructurada completa: se guarda tal cual, sin gastar IA.
  if (meta.web && meta.lang === 'es' && meta.web.ingredientes.length && meta.web.pasos.length && !texto && !video && !foto) {
    return { ...recetaSinIA(meta.web, usadas), video_url: fuenteUrl, autor_video: meta.autor ?? '', fuente_texto: meta.texto ?? '', imagen };
  }

  // Sin nada que leer: el navegador abre el selector de vídeo y el enlace se queda para guardarlo.
  if (!meta.texto && !meta.receta && !meta.youtube && !texto && !video && !foto) {
    const red = /tiktok\.com/.test(fuenteUrl) ? 'TikTok' : /instagram\.com/.test(fuenteUrl) ? 'Instagram' : '';
    throw rechazo(422, red
      ? `${red} no deja leer la receta desde fuera. Guarda el vídeo en el móvil (Compartir → Guardar vídeo, o grábalo con la grabación de pantalla) y elígelo aquí abajo: el enlace se queda guardado con la receta.`
      : 'No he podido leer ese enlace. Sube el vídeo o pega el texto de la receta aquí abajo.', 'subir_video');
  }

  let archivo = null;
  try {
    if (video) archivo = await subirAGemini(...(await descargarVideo(video, auth)));
    const receta = await gemini({ meta, texto: texto.slice(0, 8000), imagen, foto, video: archivo, etiquetas: usadas });
    if (!receta.es_receta) throw rechazo(422, receta.nota || 'Eso no parece una receta.');
    // El texto original se guarda con la receta: si el vídeo desaparece, queda la fuente.
    const fuente_texto = [meta.texto, texto].filter(Boolean).join('\n\n').slice(0, 20000);
    return { ...receta, video_url: fuenteUrl, autor_video: meta.autor ?? '', fuente_texto, imagen };
  } finally {
    // Gemini lo borraría a las 48 h; mejor no dejarlo allí.
    if (archivo) await fetch(`${GEMINI}/v1beta/${archivo.name}`, { method: 'DELETE', headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } }).catch(() => {});
  }
}

// Solo un usuario con sesión puede gastar cuota de la IA y, si está ALLOWED_EMAILS, solo esos correos.
export async function autorizado(req) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_EMAILS = '' } = process.env;
  const auth = req.headers.authorization;
  if (!auth) return false;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth } });
  if (!r.ok) return false;
  const { email = '' } = await r.json();
  const permitidos = ALLOWED_EMAILS.split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
  return !permitidos.length || permitidos.includes(email.toLowerCase());
}

// Descarga el vídeo del bucket privado con la sesión del usuario (si no es suyo, Supabase dice 400/404).
async function descargarVideo(ruta, auth) {
  const r = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/authenticated/videos/${ruta}`, { headers: auth });
  if (!r.ok) throw Object.assign(new Error(`Storage ${r.status}`), { publico: 'No se ha podido leer el vídeo subido. Prueba a subirlo otra vez.' });
  return [Buffer.from(await r.arrayBuffer()), r.headers.get('content-type')?.split(';')[0] || 'video/mp4'];
}

// API de archivos de Gemini: subida "resumable" en dos pasos y espera a que termine de procesarlo.
async function subirAGemini(buf, mime) {
  const key = { 'x-goog-api-key': process.env.GEMINI_API_KEY };
  const inicio = await fetch(`${GEMINI}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      ...key, 'Content-Type': 'application/json', 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(buf.length), 'X-Goog-Upload-Header-Content-Type': mime,
    },
    body: JSON.stringify({ file: { display_name: 'receta' } }),
  });
  const destino = inicio.headers.get('x-goog-upload-url');
  if (!destino) throw new Error(`Gemini no acepta el vídeo (${inicio.status}): ${await inicio.text()}`);
  const subida = await fetch(destino, { method: 'POST', headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, body: buf });
  let { file } = await subida.json();
  for (let i = 0; file?.state === 'PROCESSING' && i < 45; i++) {
    await new Promise(ok => setTimeout(ok, 2000));
    file = await (await fetch(`${GEMINI}/v1beta/${file.name}`, { headers: key })).json();
  }
  if (file?.state !== 'ACTIVE') {
    throw Object.assign(new Error(`Vídeo en Gemini: ${file?.state}`), { publico: 'La IA no ha podido procesar el vídeo. Prueba con un mp4 más corto.' });
  }
  return file;
}

// vm.tiktok.com/xxx, tiktok.com/t/xxx → URL completa. A TikTok e Instagram se les quita además
// el ?_r=1&_t=…/?igsh=… de seguimiento que añaden al compartir.
export async function canonica(url) {
  let u = new URL(url);
  if (/^(vm|vt)\.tiktok\.com$/.test(u.hostname) || (u.hostname.endsWith('tiktok.com') && u.pathname.startsWith('/t/'))) {
    u = new URL((await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA } })).url);
  }
  return /(^|\.)(tiktok|instagram)\.com$/.test(u.hostname) ? u.origin + u.pathname : url;
}

// Reúne todo lo que se puede saber del enlace: texto, autor, imagen y receta estructurada.
export async function metadatos(url) {
  const host = new URL(url).hostname;
  const esTikTok = host.endsWith('tiktok.com');
  const esYouTube = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(host);
  const meta = { texto: '', autor: '', imagen: '', receta: null, youtube: esYouTube ? url : null };

  const oembed = esTikTok ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`
    : esYouTube ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}` : null;
  if (oembed) {
    const r = await fetch(oembed, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (r?.ok) {
      const j = await r.json();
      meta.texto = j.title ?? '';
      meta.autor = j.author_unique_id ? `@${j.author_unique_id}` : j.author_name ?? '';
      meta.imagen = j.thumbnail_url ?? '';
    }
  }
  // TikTok: desde 2026 su oEmbed solo devuelve el reproductor (sin descripción ni autor) y a menudo
  // contesta 429, y su página no se deja leer. Del enlace solo sale el autor; la receta, del vídeo
  // subido o del texto pegado. Al resto le leemos la página.
  if (esTikTok) meta.autor ||= url.match(/tiktok\.com\/(@[\w.-]+)/)?.[1] ?? '';
  else {
    const p = await leerPagina(url, host.endsWith('instagram.com') ? UA_PREVIEW : UA);
    meta.texto = [meta.texto, p.title, p.description, p.texto].filter(Boolean).join('\n\n').slice(0, 15000);
    meta.imagen ||= p.image ?? '';
    meta.receta = p.receta;
    meta.web = p.web;
    meta.lang = p.lang;
    if (host.endsWith('instagram.com') && !meta.autor) meta.autor = p.title?.match(/^(.+?) (?:en|on) Instagram/)?.[1] ?? '';
  }
  return meta;
}

async function leerPagina(url, ua) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': ua, 'Accept-Language': 'es-ES,es;q=0.9' } });
    if (!r.ok) return {};
    return analizarHtml((await r.text()).slice(0, 2_000_000));
  } catch {
    return {};
  }
}

const decodificar = s => s?.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&');

// Extrae de un HTML: Open Graph, receta schema.org (JSON-LD) y el texto visible.
export function analizarHtml(html) {
  const og = p => decodificar(html.match(new RegExp(`<meta[^>]+(?:property|name)=["']og:${p}["'][^>]*content=["']([^"']*)`, 'i'))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']og:${p}["']`, 'i'))?.[1]);

  let receta = null;
  for (const [, json] of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { receta = buscarReceta(JSON.parse(json)); } catch { /* JSON-LD roto: lo ignoramos */ }
    if (receta) break;
  }
  const imagenReceta = receta && [receta.image].flat()[0];

  // Si hay receta estructurada no hace falta el texto de la página: es ruido y gasta cuota.
  const texto = receta ? '' : decodificar(html
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, 12000);

  return {
    lang: html.match(/<html[^>]*\blang=["']?([a-z]{2})/i)?.[1]?.toLowerCase() ?? '',
    web: receta && recetaWeb(receta),
    title: og('title'), description: og('description'), texto,
    image: (typeof imagenReceta === 'string' ? imagenReceta : imagenReceta?.url) || og('image'),
    receta: receta && JSON.stringify({
      nombre: receta.name, descripcion: receta.description, raciones: receta.recipeYield,
      tiempo: receta.totalTime ?? receta.cookTime, categoria: receta.recipeCategory,
      ingredientes: receta.recipeIngredient, pasos: receta.recipeInstructions,
    }).slice(0, 12000),
  };
}

// Receta schema.org → los campos de Órbita. Sirve para guardarla sin IA (ver recetaSinIA).
const limpio = v => (typeof v === 'string' ? decodificar(v.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '');
const entero = v => { const n = parseInt(String([v].flat()[0] ?? '').match(/\d+/)?.[0], 10); return n > 0 ? n : null; };
// "PT1H30M" → 90. Solo horas y minutos: ninguna receta tarda días.
const minutosISO = d => { const t = String(d ?? '').split('T')[1] ?? ''; const m = (+t.match(/(\d+)H/)?.[1] || 0) * 60 + (+t.match(/(\d+)M/)?.[1] || 0); return m || null; };
const pasosDe = ins => typeof ins === 'string'
  ? ins.split(/\n+/).map(limpio).filter(Boolean)
  : [ins ?? []].flat().flatMap(p => (typeof p === 'string' ? [limpio(p)] : p?.itemListElement ? pasosDe(p.itemListElement) : [limpio(p?.text ?? p?.name)])).filter(Boolean);

function recetaWeb(r) {
  return {
    titulo: limpio(r.name), descripcion: limpio(r.description),
    ingredientes: [r.recipeIngredient ?? r.ingredients ?? []].flat().map(limpio).filter(Boolean),
    pasos: pasosDe(r.recipeInstructions),
    tiempo_min: minutosISO(r.totalTime ?? r.cookTime), raciones: entero(r.recipeYield),
    kcal: entero(r.nutrition?.calories), proteinas: entero(r.nutrition?.proteinContent),
    pistas: [r.recipeCategory, r.keywords, r.recipeCuisine].flat().filter(x => typeof x === 'string').join(', '),
  };
}

// Clasifica sin IA por palabras del título y de las categorías de la web. Las etiquetas solo se
// reutilizan de las que ya usas. La nota avisa de que conviene revisar.
export function recetaSinIA(web, usadas = []) {
  const cabeza = normalizarTexto(`${web.titulo} ${web.pistas}`);
  const todo = normalizarTexto(`${cabeza} ${web.ingredientes.join(' ')}`);
  const momento = /desayun|brunch|tostada|porridge|gachas|tortitas|pancake|granola/.test(cabeza) ? 'desayuno'
    : /postre|merienda|bizcocho|galleta|tarta|magdalena|muffin|brownie|cookie|crepe/.test(cabeza) ? 'merienda'
    : /\bcenas?\b/.test(cabeza) ? 'cena' : 'comida';
  const tipo = /frit|rebozad|tarta|bizcocho|chocolate|brownie|galleta|cookie|donut|nata|postre|hamburguesa|pizza|caramelo|croqueta|churro|bechamel/.test(cabeza) ? 'gocheo' : 'sana';
  const palabra = e => new RegExp(`\\b${normalizarTexto(e).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  const etiquetas = usadas.filter(e => palabra(e).test(todo)).slice(0, 4);
  return {
    es_receta: true, titulo: web.titulo, descripcion: web.descripcion, momento, tipo,
    tiempo_min: web.tiempo_min, raciones: web.raciones, ingredientes: web.ingredientes, pasos: web.pasos,
    etiquetas, kcal: web.kcal, proteinas: web.proteinas,
    nota: 'Sacada tal cual de la receta de la web, sin gastar IA. Revisa el momento, el tipo y las etiquetas.',
  };
}

function buscarReceta(nodo) {
  if (Array.isArray(nodo)) {
    for (const n of nodo) { const r = buscarReceta(n); if (r) return r; }
    return null;
  }
  if (!nodo || typeof nodo !== 'object') return null;
  if ([nodo['@type']].flat().includes('Recipe')) return nodo;
  return buscarReceta(nodo['@graph']);
}

async function aDataURL(src) {
  try {
    const r = await fetch(src, { headers: { 'User-Agent': UA } });
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !type.startsWith('image/')) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 5_000_000) return null;
    return `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

export const enLinea = dataUrl => {
  const [, mime, data] = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  return { inline_data: { mime_type: mime, data } };
};

async function gemini({ meta, texto, imagen, foto, video, etiquetas }) {
  const parts = [{ text: PROMPT }];
  if (meta.texto) parts.push({ text: `DESCRIPCIÓN / TEXTO DE LA FUENTE:\n${meta.texto}` });
  if (meta.receta) parts.push({ text: `RECETA ESTRUCTURADA DE LA WEB:\n${meta.receta}` });
  if (texto) parts.push({ text: `TEXTO DEL USUARIO:\n${texto}` });
  if (etiquetas.length) parts.push({ text: `ETIQUETAS QUE YA USO:\n${etiquetas.join(', ')}` });
  if (imagen) parts.push(enLinea(imagen));
  if (foto) parts.push(enLinea(foto));
  if (video) parts.push({ file_data: { mime_type: video.mimeType, file_uri: video.uri } });
  // Gemini puede ver vídeos públicos de YouTube directamente desde el enlace.
  if (meta.youtube && !video) parts.push({ file_data: { file_uri: meta.youtube } });
  // La miniatura de la web solo ayuda: sin ella, el texto basta para tirar de Groq.
  return pedirIA(parts, SCHEMA, 0.2, { textoBasta: !foto && !video && !meta.youtube });
}

// Llamada a la IA con respuesta JSON según `schema` (formato de esquema de Gemini). La usa también api/ia.js.
// Primero Gemini; si falla por lo que sea (sin cuota, saturada, clave caducada) y la petición es solo
// texto, Groq. Lo que necesita ver un vídeo o una foto solo lo puede hacer Gemini.
export async function pedirIA(parts, schema, temperature = 0.2, { textoBasta = !tieneMedia(parts) } = {}) {
  let fallo = null;
  if (process.env.GEMINI_API_KEY) {
    try { return await pedirGemini(parts, schema, temperature); } catch (err) { fallo = err; }
  }
  if (process.env.GROQ_API_KEY && textoBasta) {
    try { return await pedirGroq(parts.filter(p => p.text), schema, temperature); } catch (err) { fallo ??= err; }
  }
  throw fallo ?? Object.assign(new Error('sin IA para medios'), { publico: 'Para leer vídeos y fotos hace falta GEMINI_API_KEY.' });
}

const tieneMedia = parts => parts.some(p => p.inline_data || p.file_data);

// Con vídeo o imagen, primero el modelo bueno; solo texto, primero el ligero, que tiene más cuota gratis.
function modelosGemini(parts) {
  const orden = tieneMedia(parts) ? ['gemini-flash-latest', 'gemini-flash-lite-latest'] : ['gemini-flash-lite-latest', 'gemini-flash-latest'];
  const fijo = process.env.GEMINI_MODEL;
  return fijo ? [fijo, ...orden.filter(m => m !== fijo)] : orden;
}

async function pedirGemini(parts, schema, temperature) {
  const body = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature },
  });

  // 503 = modelo saturado: reintenta una vez y, si sigue, cambia de modelo.
  // 429 = cuota gastada en ese modelo: pasa directamente al siguiente.
  // 504 = no contesta a tiempo (a veces se queda colgado sin dar error): también pasa al siguiente.
  let r;
  for (const modelo of modelosGemini(parts)) {
    for (let intento = 0; intento < 2; intento++) {
      r = await fetch(`${GEMINI}/v1beta/models/${modelo}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body,
        signal: AbortSignal.timeout(50_000),
      }).catch(err => { if (err.name === 'TimeoutError') return { status: 504 }; throw err; });
      if (r.status !== 503) break;
      await new Promise(ok => setTimeout(ok, 2000));
    }
    if (![503, 429, 504].includes(r.status)) break;
  }
  if (r.status === 503) throw Object.assign(new Error('503'), { publico: 'La IA de Google está saturada ahora mismo. Prueba en unos minutos.' });
  if (r.status === 429) throw Object.assign(new Error('429'), { publico: 'Has llegado al límite gratuito de la IA por ahora. Prueba en unos minutos.' });
  if (r.status === 504) throw Object.assign(new Error('504'), { publico: 'La IA de Google no responde ahora mismo. Prueba en unos minutos.' });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${await r.text()}`);

  const j = await r.json();
  const out = j.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('');
  if (!out) throw new Error(`Gemini sin respuesta: ${JSON.stringify(j).slice(0, 500)}`);
  return JSON.parse(out);
}

// Groq (capa gratuita, solo texto): API compatible con OpenAI y JSON con esquema.
async function pedirGroq(parts, schema, temperature) {
  const r = await fetch(GROQ, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
      temperature, reasoning_effort: 'low',
      messages: [{ role: 'user', content: parts.map(p => p.text).join('\n\n') }],
      response_format: { type: 'json_schema', json_schema: { name: 'respuesta', schema: aJsonSchema(schema) } },
    }),
    signal: AbortSignal.timeout(50_000),
  }).catch(err => { if (err.name === 'TimeoutError') return { status: 504 }; throw err; });
  if (r.status === 429) throw Object.assign(new Error('Groq 429'), { publico: 'Has llegado al límite gratuito de la IA por ahora. Prueba en unos minutos.' });
  if (r.status === 504) throw Object.assign(new Error('Groq 504'), { publico: 'La IA no responde ahora mismo. Prueba en unos minutos.' });
  if (!r.ok) throw new Error(`Groq ${r.status}: ${await r.text()}`);
  const out = (await r.json()).choices?.[0]?.message?.content;
  if (!out) throw new Error('Groq sin respuesta');
  return JSON.parse(out);
}

// Esquema de Gemini (type: 'OBJECT', nullable) → JSON Schema estándar (type: 'object', ['x', 'null']).
export function aJsonSchema(s) {
  const tipo = s.type.toLowerCase();
  const out = { type: s.nullable ? [tipo, 'null'] : tipo };
  if (s.enum) out.enum = s.nullable ? [...s.enum, null] : s.enum;
  if (s.items) out.items = aJsonSchema(s.items);
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, aJsonSchema(v)]));
    out.required = s.required ?? [];
    out.additionalProperties = false;
  }
  return out;
}
