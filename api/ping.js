// GET /api/ping: lo llama cada día un cron de Vercel (vercel.json) para que Supabase no pause
// el proyecto, que en el plan gratis se pausa tras 7 días sin uso.
export default async function handler(req, res) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/recetas?select=id&limit=1`, { headers: { apikey: SUPABASE_ANON_KEY } }).catch(() => null);
  res.status(r?.ok ? 200 : 502).json({ ok: !!r?.ok });
}
