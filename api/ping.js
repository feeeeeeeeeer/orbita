// GET /api/ping: lo llama cada día un cron de Vercel (vercel.json) para que Supabase no pause
// el proyecto, que en el plan gratis se pausa tras 7 días sin uso. También manda los avisos de
// dinero por Telegram, pero solo si quien llama es el cron (Vercel manda CRON_SECRET): así nadie
// más puede hacerte llegar mensajes abriendo la URL.
import { avisar } from './telegram.js';

export default async function handler(req, res) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, CRON_SECRET } = process.env;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/recetas?select=id&limit=1`, { headers: { apikey: SUPABASE_ANON_KEY } }).catch(() => null);
  let avisos = null;
  if (CRON_SECRET && req.headers.authorization === `Bearer ${CRON_SECRET}`) {
    avisos = await avisar().catch(err => { console.error('Avisos:', err); return -1; });
  }
  res.status(r?.ok ? 200 : 502).json({ ok: !!r?.ok, avisos });
}
