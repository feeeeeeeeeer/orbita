// Bot de Telegram: Jarvis desde el chat. Telegram llama aquí (webhook) con cada mensaje tuyo.
//   Texto («he gastado 15 € en comer», «reunión a las 15h») → Jarvis lo apunta en la web.
//   Un enlace o una foto de una receta → se importa al recetario (lo mismo que el atajo del iPhone).
//   GET /api/telegram → conecta el bot con esta web (ábrelo una vez en el navegador tras desplegar).
// Solo atiende al chat TELEGRAM_CHAT_ID y escribe con la clave de servicio en las filas de ATAJO_USER_ID.
import { createHash, timingSafeEqual } from 'node:crypto';
import { sb, guardarDesdeAtajo } from './atajo.js';
import { preguntarJarvis } from './ia.js';
import { mensajeError } from './importar.js';
import { primerEnlace } from '../js/enlaces.js';
import { armarContexto, ejecutarAcciones } from '../js/jarvis-nucleo.js';

const NECESARIAS = ['TELEGRAM_BOT_TOKEN', 'ATAJO_USER_ID', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL'];
const ZONA = () => process.env.TZ_ATAJO || 'Europe/Madrid';

// Telegram firma cada llamada con este secreto (se lo damos al conectar). Sale del token: una variable menos.
const secreto = () => createHash('sha256').update(`orbita:${process.env.TELEGRAM_BOT_TOKEN}`).digest('hex');
const tg = async (metodo, datos) => {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${metodo}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram (${metodo}): ${j.description}`);
  return j.result;
};

export default async function handler(req, res) {
  const falta = NECESARIAS.find(k => !process.env[k]);
  if (falta) return res.status(500).json({ mensaje: `Falta ${falta} en las variables de entorno.` });
  const origen = `${req.headers['x-forwarded-proto'] ?? 'https'}://${req.headers.host}`;

  if (req.method === 'GET') {
    // Conectar es inofensivo: solo puede apuntar el bot a esta misma web, con su secreto.
    await tg('setWebhook', { url: `${origen}/api/telegram`, secret_token: secreto(), allowed_updates: ['message'] });
    return res.status(200).send('Bot conectado. Escríbele en Telegram.');
  }
  const firma = Buffer.from(String(req.headers['x-telegram-bot-api-secret-token'] ?? ''));
  const bueno = Buffer.from(secreto());
  if (firma.length !== bueno.length || !timingSafeEqual(firma, bueno)) return res.status(401).end();

  const update = typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {};
  const m = update.message;
  if (!m) return res.status(200).end();
  const chat = m.chat.id;
  const decir = texto => tg('sendMessage', { chat_id: chat, text: texto.slice(0, 4000), disable_web_page_preview: true });

  try {
    // Primera vez: aún no sabe cuál es tu chat. Te lo dice y no hace nada más.
    if (String(chat) !== process.env.TELEGRAM_CHAT_ID) {
      if (!process.env.TELEGRAM_CHAT_ID) await decir(`Tu chat es ${chat}. Ponlo en TELEGRAM_CHAT_ID en Vercel, vuelve a desplegar y ya podemos hablar.`);
      return res.status(200).end();
    }
    if (m.text === '/start') {
      await decir('A sus órdenes. Dime qué has gastado, qué tienes que hacer, cuántos pasos llevas o pásame una receta (enlace o foto).');
      return res.status(200).end();
    }
    await tg('sendChatAction', { chat_id: chat, action: 'typing' });
    // ponytail: si algo tarda más de lo que Telegram espera, lo reenvía y podría apuntarse dos veces;
    // guardar los update_id ya vistos si pasa.
    await decir(await responder(m, origen));
  } catch (err) {
    console.error(err);
    await decir(mensajeError(err)).catch(() => {});
  }
  res.status(200).end();
}

async function responder(m, origen) {
  const texto = m.text ?? m.caption ?? '';
  if (m.photo) {
    const foto = await descargarFoto(m.photo.at(-1).file_id);
    const r = await guardarDesdeAtajo({ texto, foto }, origen);
    return [r.mensaje, r.enlace].filter(Boolean).join('\n');
  }
  if (primerEnlace(texto)) {
    const r = await guardarDesdeAtajo({ texto }, origen);
    return [r.mensaje, r.enlace].filter(Boolean).join('\n');
  }
  if (!texto.trim()) return 'Solo entiendo texto, enlaces y fotos de recetas.';

  const ahora = new Date();
  const h = ahora.toLocaleDateString('sv-SE', { timeZone: ZONA() });
  const hora = ahora.toLocaleTimeString('es-ES', { timeZone: ZONA(), hour: '2-digit', minute: '2-digit' });
  // Si respondes a un mensaje de Jarvis, ese mensaje es la conversación anterior («¿y mañana?»).
  const historial = m.reply_to_message?.text ? [{ rol: 'jarvis', texto: m.reply_to_message.text }] : [];
  const contexto = armarContexto(await misDatos(), { h, hora, charla: `${historial[0]?.texto ?? ''} ${texto}` });
  const ia = await preguntarJarvis({ mensaje: texto, historial, contexto });
  const { hechos } = await ejecutarAcciones(ia.acciones, db, h);
  return [ia.respuesta, ...hechos.map(x => `· ${x}`)].join('\n');
}

async function descargarFoto(fileId) {
  const { file_path } = await tg('getFile', { file_id: fileId });
  const r = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${file_path}`);
  if (!r.ok) throw new Error(`Telegram no da la foto (${r.status})`);
  return `data:image/jpeg;base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
}

/* ---------- datos con la clave de servicio: siempre filtrando por ATAJO_USER_ID ---------- */

const yo = () => process.env.ATAJO_USER_ID;
async function leer(tabla, consulta = 'order=creado') {
  const r = await sb(`/rest/v1/${tabla}?user_id=eq.${yo()}&select=*&${consulta}`);
  if (!r.ok) throw new Error(`Supabase no da ${tabla} (${r.status}): ${await r.text()}`);
  return r.json();
}
async function escribir(tabla, fila, conflicto = '') {
  const r = await sb(`/rest/v1/${tabla}${conflicto && `?on_conflict=${conflicto}`}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ ...fila, user_id: yo() }),
  });
  if (!r.ok) throw new Error(`Supabase no guarda en ${tabla} (${r.status}): ${await r.text()}`);
  return (await r.json())[0];
}

async function misDatos() {
  const [tareas, habitos, movs, dias, ingestas, entrenos, [perfil = {}], recetas, comidas, cuentas, huchas] = await Promise.all([
    leer('tareas'), leer('habitos'), leer('movimientos', 'order=fecha'), leer('dias', 'order=fecha'),
    leer('ingestas'), leer('entrenos'), leer('perfil', 'limit=1'), leer('recetas', 'order=creado.desc'), leer('comidas', 'order=fecha'),
    leer('cuentas').catch(() => []), leer('huchas').catch(() => []), // sin las tablas aún, sin ellas
  ]);
  return { tareas, habitos, movs, dias, ingestas, entrenos, perfil, recetas, comidas, cuentas, huchas };
}

// Lo que necesita ejecutarAcciones (js/jarvis-nucleo.js), igual que store.js en el navegador.
const db = {
  guardarFila: (tabla, fila) => escribir(tabla, fila),
  filas: tabla => leer(tabla),
  guardarDia: (fecha, cambios) => escribir('dias', { ...cambios, fecha }, 'user_id,fecha'),
  receta: async id => (await leer('recetas', `id=eq.${encodeURIComponent(id)}`))[0],
  addComida: comida => escribir('comidas', comida),
};
