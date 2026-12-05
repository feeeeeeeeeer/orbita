// Copia todos los datos de un proyecto de Supabase a otro (tablas + fotos + vídeos), cambiando el
// id de usuario viejo por el nuevo (se emparejan por email: regístrate antes en la web nueva).
// Uso: node scripts/migrar.mjs            → con SUPABASE_URL_NUEVA y SUPABASE_SERVICE_ROLE_KEY_NUEVA en .env migra;
//      sin ellas, solo cuenta lo que hay en el proyecto viejo (no toca nada).
// Se puede repetir sin duplicar: las filas se insertan por id (upsert) y los archivos con x-upsert.
process.loadEnvFile('.env');
const VIEJO = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
const NUEVO = { url: process.env.SUPABASE_URL_NUEVA, key: process.env.SUPABASE_SERVICE_ROLE_KEY_NUEVA };
const SECO = !NUEVO.url || !NUEVO.key;
const TABLAS = ['recetas', 'comidas', 'lista_compra', 'movimientos', 'tareas', 'habitos', 'dias', 'entrenos', 'ingestas', 'perfil'];

const pedir = async (p, ruta, opciones = {}) => {
  const r = await fetch(p.url + ruta, { ...opciones, headers: { apikey: p.key, Authorization: `Bearer ${p.key}`, ...opciones.headers } });
  if (!r.ok) throw Object.assign(new Error(`${r.status} ${ruta}: ${(await r.text()).slice(0, 200)}`), { status: r.status });
  return r;
};
const usuarios = async p => (await (await pedir(p, '/auth/v1/admin/users?per_page=1000')).json()).users;

async function filas(p, tabla, uid) {
  const todas = [];
  for (let desde = 0; ; desde += 1000) {
    const lote = await (await pedir(p, `/rest/v1/${tabla}?select=*&user_id=eq.${uid}&offset=${desde}&limit=1000`)).json();
    todas.push(...lote);
    if (lote.length < 1000) return todas;
  }
}

async function archivos(p, bucket, prefijo) {
  const res = [];
  for (let offset = 0; ; offset += 1000) {
    const lote = await (await pedir(p, `/storage/v1/object/list/${bucket}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: prefijo, limit: 1000, offset }),
    })).json();
    for (const o of lote) {
      const ruta = `${prefijo}/${o.name}`;
      if (o.id) res.push({ ruta, tipo: o.metadata?.mimetype });
      else res.push(...await archivos(p, bucket, ruta)); // carpeta
    }
    if (lote.length < 1000) return res;
  }
}

const viejos = await usuarios(VIEJO);
const nuevos = SECO ? [] : await usuarios(NUEVO);
for (const u of viejos) {
  const n = nuevos.find(x => x.email?.toLowerCase() === u.email?.toLowerCase());
  console.log(`\n== ${u.email}${SECO ? '' : n ? ` → id nuevo ${n.id}` : ' → NO está registrado en el proyecto nuevo, lo salto'}`);
  if (!SECO && !n) continue;
  const cambiar = x => JSON.parse(JSON.stringify(x).replaceAll(VIEJO.url, NUEVO.url ?? VIEJO.url).replaceAll(u.id, n?.id ?? u.id));

  for (const bucket of ['fotos', 'videos']) {
    let lista;
    try { lista = await archivos(VIEJO, bucket, u.id); } catch (e) { console.log(`  ${bucket}: no se puede leer (${e.message})`); continue; }
    console.log(`  ${bucket}: ${lista.length} archivos`);
    if (SECO) continue;
    for (const { ruta, tipo } of lista) {
      const datos = await (await pedir(VIEJO, `/storage/v1/object/${bucket}/${ruta}`)).arrayBuffer();
      await pedir(NUEVO, `/storage/v1/object/${bucket}/${cambiar(ruta)}`, { method: 'POST', headers: { 'Content-Type': tipo || 'application/octet-stream', 'x-upsert': 'true' }, body: datos });
    }
  }

  for (const t of TABLAS) {
    let datos;
    try { datos = await filas(VIEJO, t, u.id); } catch (e) { console.log(`  ${t}: no existe en el viejo (${e.status})`); continue; }
    console.log(`  ${t}: ${datos.length} filas`);
    if (SECO || !datos.length) continue;
    await pedir(NUEVO, `/rest/v1/${t}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(cambiar(datos)),
    });
  }
}
console.log(SECO ? '\nSolo lectura: añade SUPABASE_URL_NUEVA y SUPABASE_SERVICE_ROLE_KEY_NUEVA al .env para migrar.' : '\nMigración terminada.');
