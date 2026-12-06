// Atajo de iPhone: Safari no deja que una web reciba lo que se comparte, así que un Atajo de iOS
// habla directamente con Órbita. Con el token del atajo (cabecera Authorization: Bearer <ATAJO_TOKEN>):
//   GET  /api/atajo                          → { ruta, subida }  subida: URL firmada para hacer PUT del vídeo
//                                               directamente a Supabase (Vercel no acepta más de 4,5 MB).
//   POST /api/atajo { url?, texto?, ruta? }  → { mensaje, enlace }  importa con la IA y guarda la receta.
//   POST /api/atajo { pasos, fecha? }        → { mensaje }  guarda los pasos del día (atajo «Pasos a Órbita»).
// Escribe con la clave de servicio de Supabase, siempre en la carpeta y las filas de ATAJO_USER_ID.
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { importarReceta, mensajeError, canonica } from './importar.js';
import { claveEnlace, primerEnlace } from '../js/enlaces.js';

const NECESARIAS = ['ATAJO_TOKEN', 'ATAJO_USER_ID', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL'];

export default async function handler(req, res) {
  const falta = NECESARIAS.find(k => !process.env[k]);
  if (falta) return res.status(500).json({ mensaje: `Falta ${falta} en las variables de entorno.` });
  if (!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY) return res.status(500).json({ mensaje: 'Falta GEMINI_API_KEY o GROQ_API_KEY en las variables de entorno.' });
  if (!tokenValido(req.headers.authorization)) return res.status(401).json({ mensaje: 'El token del atajo no es correcto.' });

  try {
    if (req.method === 'GET') return res.status(200).json(await prepararSubida());
    if (req.method !== 'POST') return res.status(405).json({ mensaje: 'Usa GET o POST.' });
    const datos = typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {};
    if (datos.pasos != null) return res.status(200).json(await guardarPasos(datos));
    const origen = `${req.headers['x-forwarded-proto'] ?? 'http'}://${req.headers.host}`;
    const { status, ...cuerpo } = await guardarDesdeAtajo(datos, origen);
    res.status(status).json(cuerpo);
  } catch (err) {
    console.error(err);
    res.status(502).json({ mensaje: mensajeError(err) });
  }
}

function tokenValido(cabecera = '') {
  const dado = Buffer.from(cabecera.replace(/^Bearer\s+/i, ''));
  const bueno = Buffer.from(process.env.ATAJO_TOKEN);
  return bueno.length >= 24 && dado.length === bueno.length && timingSafeEqual(dado, bueno);
}

// Las claves nuevas de Supabase (sb_secret_…) van en "apikey"; las antiguas (JWT), también en Authorization.
export const servicio = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` });
export const sb = (ruta, opciones = {}) =>
  fetch(`${process.env.SUPABASE_URL}${ruta}`, { ...opciones, headers: { ...servicio(), ...opciones.headers } });

async function prepararSubida() {
  const ruta = `${process.env.ATAJO_USER_ID}/${randomUUID()}.mp4`;
  const r = await sb(`/storage/v1/object/upload/sign/videos/${ruta}`, { method: 'POST' });
  if (!r.ok) throw new Error(`Supabase no da enlace de subida (${r.status}): ${await r.text()}`);
  const { url } = await r.json();
  return { ruta, subida: `${process.env.SUPABASE_URL}/storage/v1${url}` };
}

// También lo usa el bot de Telegram (api/telegram.js), que puede mandar una foto (data URL).
export async function guardarDesdeAtajo({ url = '', texto = '', ruta = '', foto = '' }, origen) {
  const usuario = process.env.ATAJO_USER_ID;
  if (ruta && !new RegExp(`^${usuario}/[\\w-]+\\.mp4$`).test(ruta)) return { status: 400, mensaje: 'El vídeo no es válido.' };
  const borrarVideo = () => ruta && sb(`/storage/v1/object/videos/${ruta}`, { method: 'DELETE' });
  const enRecetario = id => `${origen}/#/receta/${id}`;

  // Lo compartido desde TikTok puede llegar como enlace o como texto con el enlace dentro.
  const enlace = primerEnlace(url) || primerEnlace(texto);
  const limpio = enlace && await canonica(enlace);
  const mias = await (await sb(`/rest/v1/recetas?user_id=eq.${usuario}&select=id,titulo,video_url,etiquetas`)).json();
  const repetida = limpio && mias.find(r => r.video_url && claveEnlace(r.video_url) === claveEnlace(limpio));
  if (repetida) {
    await borrarVideo();
    return { status: 200, mensaje: `Ya la tenías: ${repetida.titulo}`, enlace: enRecetario(repetida.id) };
  }

  let d;
  try {
    const etiquetas = [...new Set(mias.flatMap(r => r.etiquetas ?? []))];
    d = await importarReceta({ url: limpio, texto: enlace ? '' : texto, video: ruta, foto, etiquetas }, servicio());
  } catch (err) {
    await borrarVideo();
    if (err.codigo === 'subir_video') {
      return { status: 422, mensaje: 'No encuentro el vídeo. Guárdalo primero (en TikTok: Compartir → Guardar vídeo) y vuelve a compartirlo con Órbita.' };
    }
    if (err.status) return { status: err.status, mensaje: err.message };
    throw err;
  }

  const fila = {
    user_id: usuario, titulo: d.titulo, descripcion: d.descripcion ?? '', momento: d.momento, tipo: d.tipo,
    tiempo_min: d.tiempo_min || null, raciones: d.raciones || null, ingredientes: d.ingredientes, pasos: d.pasos,
    kcal: d.kcal ?? null, proteinas: d.proteinas ?? null,
    etiquetas: [...new Set((d.etiquetas ?? []).map(e => e.trim().toLowerCase()).filter(Boolean))],
    video_url: d.video_url, autor_video: d.autor_video, fuente_texto: d.fuente_texto, video_archivo: ruta,
    foto_url: d.imagen || foto ? await subirFoto(d.imagen || foto, usuario) : '',
  };
  const r = await sb('/rest/v1/recetas', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(fila),
  });
  if (!r.ok) throw new Error(`Supabase no guarda la receta (${r.status}): ${await r.text()}`);
  const [nueva] = await r.json();
  return { status: 201, mensaje: [`Guardada: ${nueva.titulo}.`, d.nota].filter(Boolean).join(' '), enlace: enRecetario(nueva.id) };
}

// POST { pasos, fecha? }: el atajo «Pasos a Órbita» manda los pasos del día que lee de la app Salud.
// Si ya había fila de ese día, solo cambia los pasos (merge-duplicates conserva el resto).
async function guardarPasos({ pasos, fecha }) {
  const n = Math.round(Number(String(pasos).replace(/[.\s]/g, '').replace(',', '.')));
  if (!Number.isFinite(n) || n < 0 || n > 200000) return { mensaje: 'Los pasos no son un número válido.' };
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '') ? fecha
    : new Date().toLocaleDateString('sv-SE', { timeZone: process.env.TZ_ATAJO || 'Europe/Madrid' });
  const r = await sb('/rest/v1/dias?on_conflict=user_id,fecha', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ user_id: process.env.ATAJO_USER_ID, fecha: dia, pasos: n }),
  });
  if (!r.ok) throw new Error(`Supabase no guarda los pasos (${r.status}): ${await r.text()}`);
  return { mensaje: `${n.toLocaleString('es-ES')} pasos guardados.` };
}

// La imagen que trae la fuente (miniatura de YouTube, foto de la web) se guarda como foto propia.
async function subirFoto(dataUrl, usuario) {
  const [, tipo, b64] = dataUrl.match(/^data:([^;]+);base64,(.+)$/s) ?? [];
  if (!b64) return '';
  const ruta = `${usuario}/${randomUUID()}.jpg`;
  const r = await sb(`/storage/v1/object/fotos/${ruta}`, { method: 'POST', headers: { 'Content-Type': tipo }, body: Buffer.from(b64, 'base64') });
  return r.ok ? `${process.env.SUPABASE_URL}/storage/v1/object/public/fotos/${ruta}` : '';
}
