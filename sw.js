// Service worker: guarda la app para que abra rápido y también sin conexión.
// Red primero (así siempre ves la última versión) y, si no hay red, lo último guardado.
// Las recetas en sí las guarda js/store.js en el navegador.
const CACHE = 'orbita-v2';
const BASICO = ['./', 'index.html', 'css/styles.css', 'js/app.js', 'js/store.js', 'js/lista.js', 'js/enlaces.js', 'js/config.js',
  'js/util.js', 'js/calculos.js', 'js/vida.js', 'js/vida-comun.js', 'js/dinero.js', 'js/dia.js', 'js/salud.js',
  'js/jarvis.js', 'js/jarvis-nucleo.js', 'js/revision.js', 'js/buscar.js',
  'img/icon.svg', 'img/icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASICO)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(claves => Promise.all(claves.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const guardar = (req, r) => {
  if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
  return r;
};

// Compartir con Órbita desde otra app (share_target del manifest, Android): un enlace, un texto o el
// propio vídeo. Se deja en la caché y la app lo recoge en #/nueva?compartido=1 (ver recogerCompartido).
async function recibirCompartido(req) {
  const f = await req.formData();
  const c = await caches.open(CACHE);
  await c.put('compartido/datos', new Response(JSON.stringify({ title: f.get('title') ?? '', text: f.get('text') ?? '', url: f.get('url') ?? '' })));
  const video = f.get('video');
  if (video instanceof File && video.size) {
    await c.put('compartido/video', new Response(video, { headers: { 'Content-Type': video.type, 'X-Nombre': encodeURIComponent(video.name) } }));
  } else await c.delete('compartido/video');
  return Response.redirect(new URL('./#/nueva?compartido=1', self.registration.scope).href, 303);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/compartir')) return e.respondWith(recibirCompartido(e.request));
  if (e.request.method !== 'GET') return;
  // supabase-js viene del CDN con versión fija: si ya está guardado no cambia, y sin él la app no arranca.
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.match(e.request).then(r => r ?? fetch(e.request).then(r => guardar(e.request, r))));
    return;
  }
  // La IA, Supabase y las fotos de fuera siempre van por la red.
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then(r => guardar(e.request, r))
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r ?? caches.match('index.html'))),
  );
});
