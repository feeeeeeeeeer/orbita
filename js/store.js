// Capa de datos: Supabase (recetas, calendario, lista de la compra, fotos y vídeos).
// Lo último que se lee se guarda en el navegador para poder abrir las recetas sin conexión.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const MOMENTOS = ['desayuno', 'comida', 'merienda', 'cena'];
export const TIPOS = ['sana', 'gocheo'];

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ---------- Copia local para usarla sin conexión ---------- */

const copia = k => JSON.parse(localStorage.getItem(`orbita.copia.${k}`) ?? 'null');
function guardarCopia(k, v) {
  try { localStorage.setItem(`orbita.copia.${k}`, JSON.stringify(v)); } catch { /* sin espacio: seguimos sin copia */ }
}
// supabase-js no lanza: devuelve { error }. Sin red el mensaje es "Failed to fetch" o parecido.
const sinRed = err => !navigator.onLine || /fetch|network|load failed/i.test(err?.message ?? '');

// Lanza la consulta y guarda copia (si hay clave). Si falla por falta de red, usa desdeCopia().
// Si el móvil ya sabe que no hay red (modo avión), ni lo intenta: supabase-js tarda segundos en rendirse.
async function leer(consulta, clave, desdeCopia) {
  if (!navigator.onLine && desdeCopia() != null) return desdeCopia();
  try {
    const { data, error } = await consulta;
    if (error) throw error;
    if (clave) guardarCopia(clave, data);
    return data;
  } catch (err) {
    const c = sinRed(err) ? desdeCopia() : null;
    if (c == null) throw err;
    return c;
  }
}

/* ---------- Recetas ---------- */

export const list = () =>
  leer(sb.from('recetas').select('*').order('creado', { ascending: false }), 'recetas', () => copia('recetas'));

export const get = id =>
  leer(sb.from('recetas').select('*').eq('id', id).maybeSingle(), null, () => copia('recetas')?.find(r => r.id === id));

// foto: Blob opcional (ya redimensionado). Devuelve el id guardado.
export async function save(receta, foto) {
  const r = { ...receta };
  const anterior = r.id ? (await get(r.id))?.foto_url : '';
  if (foto) {
    // Cada usuario sube a su carpeta: las políticas de Storage solo le dejan borrar lo suyo.
    const path = `${(await user()).id}/${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from('fotos').upload(path, foto, { contentType: 'image/jpeg' });
    if (error) throw error;
    r.foto_url = sb.storage.from('fotos').getPublicUrl(path).data.publicUrl;
  }
  const { data, error } = await sb.from('recetas').upsert(r).select('id').single();
  if (error) throw error;
  if (anterior && anterior !== r.foto_url) await borrarFoto(anterior);
  return data.id;
}

export async function actualizar(id, cambios) {
  const { error } = await sb.from('recetas').update(cambios).eq('id', id);
  if (error) throw error;
}

export async function remove(id) {
  const r = await get(id);
  // Sus comidas del calendario se borran solas (on delete cascade).
  const { error } = await sb.from('recetas').delete().eq('id', id);
  if (error) throw error;
  await borrarFoto(r?.foto_url);
  if (r?.video_archivo) await borrarVideo(r.video_archivo);
}

// Solo las fotos subidas a nuestro bucket; las de fuera (enlaces externos) no se tocan.
async function borrarFoto(url) {
  const path = url?.split('/storage/v1/object/public/fotos/')[1];
  if (path) await sb.storage.from('fotos').remove([decodeURIComponent(path)]);
}

/* ---------- Calendario: comidas planificadas o ya hechas ---------- */
// Una comida = { id, fecha: 'AAAA-MM-DD', momento, receta_id, hecha }
// ponytail: se leen siempre todas y se filtran aquí (así una sola copia sirve sin conexión);
// unas 1.500 filas al año. Filtrar en Supabase si algún día pesa.

export async function comidas(desde, hasta) {
  const todas = await leer(sb.from('comidas').select('*').order('fecha'), 'comidas', () => copia('comidas'));
  return todas.filter(c => (!desde || c.fecha >= desde) && (!hasta || c.fecha <= hasta));
}

export async function addComida({ fecha, momento, receta_id, hecha = false }) {
  const { error } = await sb.from('comidas').insert({ fecha, momento, receta_id, hecha });
  if (error) throw error;
}

export async function updateComida(id, cambios) {
  const { error } = await sb.from('comidas').update(cambios).eq('id', id);
  if (error) throw error;
}

export async function removeComida(id) {
  const { error } = await sb.from('comidas').delete().eq('id', id);
  if (error) throw error;
}

/* ---------- Lista de la compra (una fila por usuario, igual en todos los dispositivos) ---------- */
// { extras: [ids de recetas sueltas], marcados: { lunes: [claves tachadas] }, personas: 0 = lo de cada receta }

const LISTA_VACIA = { extras: [], marcados: {}, personas: 0, despensa: [] };

export async function getLista() {
  const fila = await leer(sb.from('lista_compra').select('*').maybeSingle(), 'lista', () => copia('lista'));
  return { ...LISTA_VACIA, ...fila };
}

export async function saveLista(cambios) {
  const { error } = await sb.from('lista_compra').upsert({ user_id: (await user()).id, ...cambios });
  if (error) throw error;
  guardarCopia('lista', { ...copia('lista'), ...cambios });
}

/* ---------- Panel de vida: movimientos, tareas, hábitos, dias, entrenos, ingestas y perfil ---------- */
// Mismo patrón que el calendario: cada tabla se lee entera y se filtra aquí, con copia sin conexión.
// ponytail: unos miles de filas al año por tabla; filtrar por fecha en Supabase si algún día pesa.

export const VIDA = ['movimientos', 'tareas', 'habitos', 'dias', 'entrenos', 'ingestas', 'recurrentes'];

export const filas = (tabla, orden = 'creado') =>
  leer(sb.from(tabla).select('*').order(orden), tabla, () => copia(tabla));

// Inserta o actualiza (si trae id, o la clave primaria en dias). Devuelve la fila guardada.
export async function guardarFila(tabla, fila) {
  const { data, error } = await sb.from(tabla).upsert(fila).select().single();
  if (error) throw error;
  guardarCopia(tabla, [...(copia(tabla) ?? []).filter(f => !mismaFila(f, data)), data]);
  return data;
}

// Varias filas de una vez (los movimientos de un extracto).
export async function insertarFilas(tabla, nuevas) {
  const { data, error } = await sb.from(tabla).insert(nuevas).select();
  if (error) throw error;
  guardarCopia(tabla, [...(copia(tabla) ?? []), ...data]);
  return data;
}

export async function borrarFila(tabla, id) {
  const { error } = await sb.from(tabla).delete().eq('id', id);
  if (error) throw error;
  guardarCopia(tabla, (copia(tabla) ?? []).filter(f => f.id !== id));
}

const mismaFila = (a, b) => (a.id ? a.id === b.id : a.fecha === b.fecha);

// dias: una fila por fecha. Solo cambia los campos que le pases.
export async function guardarDia(fecha, cambios) {
  const actual = (await filas('dias', 'fecha')).find(d => d.fecha === fecha);
  return guardarFila('dias', { ...actual, ...cambios, fecha, user_id: (await user()).id });
}

export async function getPerfil() {
  return (await leer(sb.from('perfil').select('*').maybeSingle(), 'perfil', () => copia('perfil'))) ?? {};
}

export async function savePerfil(cambios) {
  const { data, error } = await sb.from('perfil').upsert({ ...(await getPerfil()), ...cambios, user_id: (await user()).id }).select().single();
  if (error) throw error;
  guardarCopia('perfil', data);
  return data;
}

/* ---------- Cuenta ---------- */

export async function user() {
  return (await sb.auth.getSession()).data.session?.user ?? null;
}

export function onAuth(cb) {
  sb.auth.onAuthStateChange((_e, s) => cb(s?.user ?? null));
}

const ERRORES_AUTH = {
  invalid_credentials: 'El correo o la contraseña no son correctos.',
  email_not_confirmed: 'Confirma tu cuenta con el enlace que te enviamos por correo.',
};

export async function entrar(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(ERRORES_AUTH[error.code] ?? error.message);
}

export const salir = () => sb.auth.signOut();

/* ---------- Funciones del servidor (/api) ---------- */

async function cabeceras() {
  const token = (await sb.auth.getSession()).data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function api(ruta, datos, sinServidor) {
  const res = await fetch(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await cabeceras()) },
    body: JSON.stringify(datos),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || sinServidor), { codigo: body.codigo });
  return body;
}

// { url?, texto?, video? (ruta en el bucket de vídeos), foto? (data URL), etiquetas? } → receta
export const importar = datos =>
  api('api/importar', datos, 'La importación no está disponible. Arranca el proyecto con "npm run dev".');

// { tarea: 'jarvis' | 'rutina' | 'kcal' | 'extracto', … } → ver api/ia.js
export const ia = datos =>
  api('api/ia', datos, 'La IA no está disponible. Arranca el proyecto con "npm run dev".');

/* ---------- Vídeos: se suben a una carpeta privada y se quedan como archivo de la receta ---------- */

export async function subirVideo(archivo) {
  const ext = archivo.name.split('.').pop().toLowerCase().replace(/\W/g, '') || 'mp4';
  const path = `${(await user()).id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from('videos').upload(path, archivo, { contentType: archivo.type || 'video/mp4' });
  if (error) throw new Error(`No se ha podido subir el vídeo: ${error.message}`);
  return path;
}

export const borrarVideo = path => sb.storage.from('videos').remove([path]);

// El bucket es privado: se ve con un enlace firmado que caduca en una hora.
export async function urlVideo(path) {
  const { data, error } = await sb.storage.from('videos').createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

/* ---------- Copia de seguridad ---------- */

export async function copiaDeSeguridad() {
  const [recetas, todas, lista, perfil, ...vida] = await Promise.all([list(), comidas(), getLista(), getPerfil(), ...VIDA.map(t => filas(t))]);
  return { exportado: new Date().toISOString(), recetas, comidas: todas, lista, perfil, ...Object.fromEntries(VIDA.map((t, i) => [t, vida[i]])),
    ...Object.fromEntries(await Promise.all(OPCIONALES.map(async t => [t, await filas(t).catch(() => [])]))) };
}

// Tablas nuevas: si aún no se ha ejecutado supabase/schema.sql, no existen y se siguen sin ellas.
const OPCIONALES = ['cuentas', 'huchas', 'metas']; // en este orden: las metas apuntan a huchas

// Restaura una copia de seguridad: vuelve a escribir cada fila de la copia (si existe se sobrescribe
// con la versión de la copia; si se borró, vuelve). Lo creado después de la copia no se toca.
// Las filas pasan a tu cuenta, así que sirve también para llevarte los datos a una cuenta nueva.
// Orden: lo que otros apuntan (recetas → comidas, cuentas → movimientos) va antes.
export async function restaurarCopia(copiaJson) {
  if (!copiaJson?.exportado || !Array.isArray(copiaJson.recetas)) throw new Error('Ese archivo no es una copia de Órbita.');
  const yo = (await user()).id;
  const tablas = [['recetas', copiaJson.recetas], ['comidas', copiaJson.comidas],
    ...OPCIONALES.map(t => [t, copiaJson[t]]), ...VIDA.map(t => [t, copiaJson[t]])];
  let total = 0;
  for (const [tabla, filasCopia] of tablas) {
    if (!Array.isArray(filasCopia) || !filasCopia.length) continue;
    for (let i = 0; i < filasCopia.length; i += 500) {
      const { error } = await sb.from(tabla).upsert(filasCopia.slice(i, i + 500).map(f => ({ ...f, user_id: yo })));
      if (error) throw new Error(`${tabla}: ${error.message}`);
    }
    total += filasCopia.length;
  }
  for (const [tabla, fila] of [['lista_compra', copiaJson.lista], ['perfil', copiaJson.perfil]]) {
    if (!fila || !Object.keys(fila).length) continue;
    const { error } = await sb.from(tabla).upsert({ ...fila, user_id: yo });
    if (error) throw new Error(`${tabla}: ${error.message}`);
  }
  return total;
}

/* ---------- Imágenes ---------- */

// Reduce a 1400 px de lado mayor y JPEG: las fotos del móvil pesan 5–10 MB.
export async function resizeImage(src, max = 1400) {
  const img = await createImageBitmap(src);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
}

export const dataURLToBlob = async u => (await fetch(u)).blob();
export const blobToDataURL = blob => new Promise((ok, mal) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => mal(r.error);
  r.readAsDataURL(blob);
});
