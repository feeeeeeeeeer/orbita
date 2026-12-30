import * as store from './store.js';
import { MOMENTOS, TIPOS } from './store.js';
import { juntarIngredientes, escalar, conLoQueTengo, enDespensa, leerIngrediente } from './lista.js';
import { videoEmbed, claveEnlace, primerEnlace } from './enlaces.js';
import { esc, cap, normalizarTexto, toast, momentoAhora, aFecha, hoy, sumarDias, lunesDe, fechaCorta, diaSemana, numero, euros } from './util.js';
import * as vida from './vida.js';
import * as jarvis from './jarvis.js';
import { vistaRevision } from './revision.js';
import * as buscador from './buscar.js';

const $app = document.getElementById('app');
const $auth = document.getElementById('authBtn');
document.getElementById('buscarBtn').addEventListener('click', () => buscador.abrir());
let usuario = null;

/* ---------- utilidades ---------- */

const ETIQUETA_TIPO = { sana: 'Sana', gocheo: 'Gocheo' };
const PLURAL = { desayuno: 'Desayunos', comida: 'Comidas', merienda: 'Meriendas', cena: 'Cenas' };

const semanaValida = d => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') ? lunesDe(d) : lunesDe(hoy());

const FRASE_AHORA = {
  desayuno: 'Toca desayunar.', comida: 'Hora de comer.', merienda: 'Algo para merendar.', cena: '¿Qué cenamos?',
};

function redDe(url) {
  try { return new URL(url).hostname.replace(/^www\.|^vm\.|^m\./, '').split('.')[0]; } catch { return 'vídeo'; }
}

// Saca un fotograma del vídeo (al segundo 1) para usarlo como foto de la receta.
async function fotograma(archivo) {
  const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, src: URL.createObjectURL(archivo) });
  await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = ko; });
  v.currentTime = Math.min(1, v.duration / 2);
  await new Promise(ok => { v.onseeked = ok; });
  const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
  c.getContext('2d').drawImage(v, 0, 0);
  URL.revokeObjectURL(v.src);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
}

// Una receta está probada si alguna vez la has marcado como hecha en el calendario.
async function recetasConEstado() {
  const [recetas, comidas] = await Promise.all([store.list(), store.comidas()]);
  const hechas = new Set(comidas.filter(c => c.hecha).map(c => c.receta_id));
  return recetas.map(r => ({ ...r, probada: hechas.has(r.id) }));
}

// Modo cocina: que la pantalla no se apague. El navegador suelta el bloqueo al cambiar de app,
// así que al volver se pide otra vez.
let bloqueo = null;
async function pantallaEncendida(on) {
  if (!on) { await bloqueo?.release(); bloqueo = null; return; }
  bloqueo = await navigator.wakeLock?.request('screen').catch(() => null);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.querySelector('.receta--cocina')) pantallaEncendida(true);
});

function descargar(nombre, datos) {
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' })), download: nombre,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- componentes ---------- */

// Las fotos solo aparecen si el usuario ha elegido una; sin foto no se reserva hueco.
// width/height solo dan la proporción para reservar el hueco antes de que cargue; el tamaño lo pone el CSS.
const foto = (r, cls = '') => r.foto_url ? `<img class="foto ${cls}" src="${esc(r.foto_url)}" alt="" loading="lazy" width="800" height="600">` : '';
// Solo enlaces web: un «javascript:…» pegado en el formulario no debe acabar en un href.
const enlaceWeb = u => (/^https?:\/\//i.test(u ?? '') ? u : '');

function chips(r) {
  return `<span class="chip chip--${r.tipo}">${ETIQUETA_TIPO[r.tipo]}</span>
    <span class="chip">${cap(r.momento)}</span>
    ${r.tiempo_min ? `<span class="chip">${r.tiempo_min} min</span>` : ''}
    ${r.kcal ? `<span class="chip">${numero(r.kcal)} kcal</span>` : ''}
    ${r.faltan != null ? `<span class="chip chip--probar">${r.faltan ? `Te ${r.faltan === 1 ? 'falta 1 cosa' : `faltan ${r.faltan} cosas`}` : 'Lo tienes todo'}</span>` : ''}
    ${videoEmbed(r.video_url) || r.video_archivo ? `<span class="chip chip--video">Vídeo</span>` : ''}
    ${r.probada === false ? `<span class="chip chip--probar">Por probar</span>` : ''}`;
}

const tarjeta = r => `
  <a class="card" href="#/receta/${esc(r.id)}">
    ${foto(r, 'card__foto')}
    <div class="card__body">
      <div class="chips">${chips(r)}</div>
      <h3 class="card__titulo">${esc(r.titulo)}</h3>
      ${r.descripcion ? `<p class="card__desc">${esc(r.descripcion)}</p>` : ''}
    </div>
  </a>`;

const estanteria = (titulo, recetas, enlace) => !recetas.length ? '' : `
  <section class="shelf">
    <div class="shelf__head wrap">
      <h2>${titulo}</h2>
      ${enlace ? `<a class="link-more" href="${enlace}">Ver todas</a>` : ''}
    </div>
    <div class="shelf__track">${recetas.map(tarjeta).join('')}</div>
  </section>`;

/* ---------- vistas ---------- */

async function vistaInicio() {
  const recetas = await recetasConEstado();
  const ahora = momentoAhora();
  const n = t => recetas.filter(r => r.tipo === t).length;

  $app.innerHTML = `
    <section class="hero">
      <h1 class="hero__title">Órbita.</h1>
      <p class="hero__sub">Lo que veo en TikTok, Instagram y la web, listo para cocinar.</p>
      <div class="hero__ctas">
        <a class="btn btn--primary" href="#/nueva">Añadir receta</a>
        <a class="link-more" href="#/explorar">Ver mis recetas</a>
        <a class="link-more" href="#/explorar?foco=tengo">Qué cocino con lo que tengo</a>
      </div>
    </section>

    ${recetas.length ? '' : `
      <section class="empty wrap">
        <h2>Aún no hay recetas.</h2>
        <p>Comparte un vídeo de TikTok o Instagram con Órbita, o pega el enlace, y la IA saca los ingredientes y los pasos.</p>
        <a class="btn btn--primary" href="#/nueva">Añadir la primera</a>
      </section>`}

    ${estanteria(FRASE_AHORA[ahora], recetas.filter(r => r.momento === ahora), `#/explorar?m=${ahora}`)}
    ${estanteria('Por probar', recetas.filter(r => !r.probada), '#/explorar?s=probar')}

    ${recetas.length ? `
    <section class="tiles wrap">
      <a class="tile tile--sana" href="#/explorar?t=sana">
        <h2>Sanas</h2>
        <p>${n('sana')} ${n('sana') === 1 ? 'receta' : 'recetas'} para cuidarse entre semana.</p>
        <span class="link-more">Ver sanas</span>
      </a>
      <a class="tile tile--gocheo" href="#/explorar?t=gocheo">
        <h2>Gocheo</h2>
        <p>${n('gocheo')} ${n('gocheo') === 1 ? 'receta' : 'recetas'} para cuando el cuerpo lo pide.</p>
        <span class="link-more">Ver gocheo</span>
      </a>
    </section>` : ''}

    ${MOMENTOS.filter(m => m !== ahora).map(m =>
      estanteria(PLURAL[m], recetas.filter(r => r.momento === m), `#/explorar?m=${m}`)).join('')}
  `;
}

async function vistaExplorar(q) {
  const recetas = await recetasConEstado();
  let m = q.get('m') || '', t = q.get('t') || '', s = q.get('s') || '', e = q.get('e') || '', texto = q.get('q') || '', tengo = q.get('tengo') || '';
  const etiquetas = [...new Set(recetas.flatMap(r => r.etiquetas ?? []))].sort((a, b) => a.localeCompare(b, 'es'));
  const NOMBRE_FILTRO = { m: 'Momento del día', t: 'Tipo', s: 'Estado' };

  const seg = (name, value, opciones) => `
    <div class="segmented" role="radiogroup" aria-label="${NOMBRE_FILTRO[name]}">
      ${opciones.map(([v, l]) => `
        <label><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${l}</span></label>`).join('')}
    </div>`;

  $app.innerHTML = `
    <section class="page-head wrap">
      <h1>Recetas</h1>
      <input class="search" type="search" placeholder="Nombre, ingrediente, etiqueta o @autor…" value="${esc(texto)}" aria-label="Buscar" autocomplete="off">
      <input class="search search--tengo" type="search" placeholder="¿Qué tienes? pollo, arroz, tomate…" value="${esc(tengo)}" aria-label="Lo que tienes en casa" autocomplete="off">
      <div class="filters">
        ${seg('m', m, [['', 'Todo'], ...MOMENTOS.map(x => [x, cap(x)])])}
        ${seg('t', t, [['', 'Todas'], ['sana', 'Sanas'], ['gocheo', 'Gocheo']])}
        ${seg('s', s, [['', 'Todas'], ['probar', 'Por probar'], ['probada', 'Probadas']])}
      </div>
      ${etiquetas.length ? `
      <div class="etiquetas" role="group" aria-label="Etiquetas">${etiquetas.map(x => `
        <button type="button" class="etiqueta" data-etiqueta="${esc(x)}" aria-pressed="${x === e}">#${esc(x)}</button>`).join('')}
      </div>` : ''}
    </section>
    <section class="grid wrap" id="grid"></section>
    <section class="respaldo wrap">
      <p>${recetas.length} ${recetas.length === 1 ? 'receta guardada' : 'recetas guardadas'}.</p>
      <button class="btn btn--secondary" type="button" id="exportar">Descargar copia de seguridad</button>
      <label class="btn btn--secondary">Restaurar copia<input type="file" id="restaurar" accept=".json,application/json" hidden></label>
    </section>`;

  const pintar = () => {
    const needle = normalizarTexto(texto);
    const base = tengo.trim() ? conLoQueTengo(recetas, tengo) : recetas;
    const res = base.filter(r =>
      (!m || r.momento === m) && (!t || r.tipo === t) && (!s || (s === 'probada') === r.probada) &&
      (!e || r.etiquetas?.includes(e)) &&
      (!needle || normalizarTexto([r.titulo, r.descripcion, r.autor_video, ...r.ingredientes, ...(r.etiquetas ?? [])].join(' ')).includes(needle)));
    document.getElementById('grid').innerHTML = res.length
      ? res.map(tarjeta).join('')
      : `<p class="grid__empty">${tengo.trim() ? 'Ninguna receta usa lo que tienes. Prueba con otros ingredientes.' : 'No hay recetas con estos filtros.'}</p>`;
    const p = new URLSearchParams(Object.entries({ m, t, s, e, q: texto, tengo }).filter(([, v]) => v));
    history.replaceState(null, '', `#/explorar${p.size ? '?' + p : ''}`);
  };

  $app.querySelector('.search').addEventListener('input', ev => { texto = ev.target.value; pintar(); });
  const campoTengo = $app.querySelector('.search--tengo');
  campoTengo.addEventListener('input', ev => { tengo = ev.target.value; pintar(); });
  if (q.get('foco') === 'tengo') campoTengo.focus();
  $app.querySelectorAll('.segmented input').forEach(i => i.addEventListener('change', ev => {
    ({ m: () => (m = ev.target.value), t: () => (t = ev.target.value), s: () => (s = ev.target.value) })[ev.target.name]();
    pintar();
  }));
  $app.querySelectorAll('[data-etiqueta]').forEach(b => b.addEventListener('click', () => {
    e = e === b.dataset.etiqueta ? '' : b.dataset.etiqueta;
    $app.querySelectorAll('[data-etiqueta]').forEach(x => x.setAttribute('aria-pressed', x.dataset.etiqueta === e));
    pintar();
  }));
  document.getElementById('exportar').addEventListener('click', async () => {
    descargar(`orbita-${hoy()}.json`, await store.copiaDeSeguridad());
    toast('Copia descargada');
  });
  document.getElementById('restaurar').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f || !confirm('¿Restaurar esta copia? Lo que haya en la copia vuelve tal como estaba entonces (también lo que borraste). Lo creado después no se toca. Los vídeos no van en la copia.')) return;
    try {
      const n = await store.restaurarCopia(JSON.parse(await f.text()));
      toast(`Copia restaurada: ${numero(n)} filas`);
      setTimeout(() => location.reload(), 1200);
    } catch (err) {
      toast(`No se ha podido restaurar: ${err.message}`);
    }
  });
  pintar();
}

async function vistaReceta(id) {
  const r = await store.get(id);
  if (!r) return vistaNoEncontrada();
  const v = videoEmbed(r.video_url);
  const [comidas, lista, archivo] = await Promise.all([
    store.comidas(),
    store.getLista().catch(() => ({ extras: [] })),
    // El vídeo guardado no caduca ni desaparece como el de la red social: si está, manda.
    r.video_archivo ? store.urlVideo(r.video_archivo).catch(() => null) : null,
  ]);
  const hechas = comidas.filter(c => c.receta_id === r.id && c.hecha).map(c => c.fecha).sort();
  let enLista = lista.extras.includes(r.id);
  const reproductor = archivo
    ? `<div class="video video--vertical"><video src="${esc(archivo)}" controls playsinline preload="metadata"></video></div>`
    : v ? `<div class="video ${v.vertical ? 'video--vertical' : ''}">
        <iframe src="${esc(v.src)}" title="Vídeo original en ${v.red}" loading="lazy"
          allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>` : '';

  $app.innerHTML = `
    <article class="receta">
      <header class="receta__hero wrap">
        <div class="chips">${chips({ ...r, probada: hechas.length > 0 })}
          ${(r.etiquetas ?? []).map(x => `<a class="chip chip--etiqueta" href="#/explorar?e=${encodeURIComponent(x)}">#${esc(x)}</a>`).join('')}</div>
        <h1>${esc(r.titulo)}</h1>
        ${r.descripcion ? `<p class="receta__desc">${esc(r.descripcion)}</p>` : ''}
        <p class="receta__meta">
          ${r.raciones ? `${r.raciones} ${r.raciones === 1 ? 'ración' : 'raciones'}` : ''}
          ${r.kcal ? `${numero(r.kcal)} kcal${r.proteinas ? ` y ${r.proteinas} g de proteína` : ''} por ración` : ''}
          ${enlaceWeb(r.video_url) ? `<a class="link-more" href="${esc(r.video_url)}" target="_blank" rel="noopener">Ver en ${v?.red ?? cap(redDe(r.video_url))}${r.autor_video ? ` (${esc(r.autor_video)})` : ''}</a>` : ''}
        </p>
        <p class="receta__historial">${hechas.length
          ? `La has hecho ${hechas.length === 1 ? 'una vez' : `${hechas.length} veces`}, la última el ${fechaCorta(hechas.at(-1))}.`
          : 'Aún no la has hecho.'}</p>
        <div class="receta__plan">
          <button class="btn btn--primary" type="button" id="cocinar" aria-pressed="false">Modo cocina</button>
          <button class="btn btn--secondary" type="button" id="hechaHoy">La he hecho hoy</button>
          <details class="planificar">
            <summary class="btn btn--secondary">Planificar</summary>
            <form id="fPlan" class="planificar__form">
              <input type="date" name="fecha" value="${hoy()}" required aria-label="Día">
              <select name="momento" aria-label="Momento">${MOMENTOS.map(m => `<option value="${m}" ${m === r.momento ? 'selected' : ''}>${cap(m)}</option>`).join('')}</select>
              <button class="btn btn--primary" type="submit">Añadir al calendario</button>
            </form>
          </details>
          <button class="btn btn--secondary" type="button" id="aLista" aria-pressed="${enLista}">${enLista ? 'En la lista de la compra' : 'Añadir a la lista'}</button>
        </div>
      </header>

      ${r.foto_url || reproductor ? `
      <div class="receta__media wrap ${r.foto_url && reproductor ? 'receta__media--video' : ''}">
        ${foto(r, 'receta__foto')}
        ${reproductor}
      </div>` : ''}

      <div class="receta__body wrap">
        <section class="ingredientes">
          <div class="ingredientes__head">
            <h2>Ingredientes</h2>
            ${r.raciones ? `
            <div class="raciones" role="group" aria-label="Raciones">
              <button type="button" class="btn btn--secondary btn--icono" data-raciones="-1" aria-label="Menos raciones">−</button>
              <span id="nRaciones" aria-live="polite">${r.raciones} ${r.raciones === 1 ? 'ración' : 'raciones'}</span>
              <button type="button" class="btn btn--secondary btn--icono" data-raciones="1" aria-label="Más raciones">+</button>
            </div>` : ''}
          </div>
          <ul>${r.ingredientes.map((x, i) => `
            <li><label><input type="checkbox" id="ing${i}"><span>${esc(x)}</span></label></li>`).join('')}</ul>
        </section>
        <section class="pasos">
          <h2>Preparación</h2>
          <ol>${r.pasos.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
        </section>
      </div>

      <section class="notas wrap">
        <h2>Mis notas</h2>
        <textarea id="notas" rows="3" placeholder="Qué cambiarías la próxima vez, con qué la acompañaste…" aria-label="Mis notas">${esc(r.notas)}</textarea>
      </section>

      ${r.fuente_texto ? `
      <details class="fuente wrap">
        <summary>Texto original</summary>
        <p>${esc(r.fuente_texto)}</p>
      </details>` : ''}

      <footer class="receta__acciones wrap">
        <a class="btn btn--secondary" href="#/editar/${esc(r.id)}">Editar</a>
        <button class="btn btn--danger" type="button" id="borrar">Eliminar</button>
      </footer>
    </article>`;

  document.title = `${r.titulo} | Órbita`;
  const art = $app.querySelector('.receta');
  let raciones = r.raciones;
  $app.querySelectorAll('[data-raciones]').forEach(b => b.addEventListener('click', () => {
    raciones = Math.max(1, raciones + Number(b.dataset.raciones));
    document.getElementById('nRaciones').textContent = `${raciones} ${raciones === 1 ? 'ración' : 'raciones'}`;
    $app.querySelectorAll('.ingredientes li span').forEach((el, i) => { el.textContent = escalar(r.ingredientes[i], raciones / r.raciones); });
  }));
  document.getElementById('cocinar').addEventListener('click', e => {
    const on = art.classList.toggle('receta--cocina');
    e.target.setAttribute('aria-pressed', on);
    pantallaEncendida(on);
    toast(on ? 'Modo cocina: la pantalla no se apaga. Toca un paso para tacharlo.' : 'Modo cocina desactivado');
    if (on) art.querySelector('.receta__body').scrollIntoView({ behavior: 'smooth' });
  });
  art.querySelector('.pasos ol').addEventListener('click', e => {
    if (art.classList.contains('receta--cocina')) e.target.closest('li')?.classList.toggle('paso--hecho');
  });
  document.getElementById('hechaHoy').addEventListener('click', async () => {
    await store.addComida({ fecha: hoy(), momento: r.momento, receta_id: r.id, hecha: true });
    toast('Apuntada en el calendario de hoy');
    vistaReceta(id);
  });
  document.getElementById('fPlan').addEventListener('submit', async e => {
    e.preventDefault();
    const { fecha, momento } = Object.fromEntries(new FormData(e.target));
    await store.addComida({ fecha, momento, receta_id: r.id, hecha: fecha < hoy() });
    toast(`Añadida al ${diaSemana(fecha)} ${fechaCorta(fecha)}`);
    e.target.closest('details').open = false;
  });
  document.getElementById('aLista').addEventListener('click', async e => {
    const extras = enLista ? lista.extras.filter(x => x !== r.id) : [...lista.extras, r.id];
    await store.saveLista({ extras });
    lista.extras = extras;
    enLista = !enLista;
    e.target.setAttribute('aria-pressed', enLista);
    e.target.textContent = enLista ? 'En la lista de la compra' : 'Añadir a la lista';
    toast(enLista ? 'Añadida a la lista de la compra' : 'Quitada de la lista');
  });
  document.getElementById('notas').addEventListener('change', async e => {
    try {
      await store.actualizar(r.id, { notas: e.target.value.trim() });
      toast('Nota guardada');
    } catch (err) {
      toast(`No se ha guardado la nota: ${err.message}`);
    }
  });
  document.getElementById('borrar').addEventListener('click', async () => {
    if (!confirm(`¿Eliminar «${r.titulo}»? No se puede deshacer.`)) return;
    await store.remove(r.id);
    toast('Receta eliminada');
    location.hash = '#/cocina';
  });
}

async function vistaFormulario(id, q = new URLSearchParams()) {
  const [r, todas] = await Promise.all([id ? store.get(id) : null, store.list()]);
  if (id && !r) return vistaNoEncontrada();
  const x = r ?? { momento: momentoAhora(), tipo: 'sana', ingredientes: [], pasos: [], etiquetas: [] };
  const usadas = [...new Set(todas.flatMap(y => y.etiquetas ?? []))];
  // fuente: texto original y vídeo guardado que trae la importación; se guardan con la receta.
  let fotoNueva = null, fotoUrl = null, fuente = {};

  const radios = (name, opciones, actual) => `
    <div class="segmented" role="radiogroup">
      ${opciones.map(v => `<label><input type="radio" name="${name}" value="${v}" ${v === actual ? 'checked' : ''} required><span>${name === 'tipo' ? ETIQUETA_TIPO[v] : cap(v)}</span></label>`).join('')}
    </div>`;

  $app.innerHTML = `
    <section class="page-head wrap wrap--narrow">
      <h1>${r ? 'Editar receta' : 'Nueva receta'}</h1>
    </section>

    ${r ? '' : `
    <section class="importar wrap wrap--narrow">
      <h2>Importar con IA</h2>
      <p>Comparte el vídeo con Órbita desde TikTok o Instagram, o pega aquí el enlace (también de YouTube o de cualquier web de recetas). La IA rellena el formulario y tú revisas antes de guardar.</p>
      <form id="fImportar" class="importar__form">
        <input type="url" name="url" placeholder="https://www.tiktok.com/@usuario/video/…" aria-label="Enlace del vídeo o la web">
        <button class="btn btn--primary" type="submit">Importar</button>
        <details>
          <summary>¿Está en un vídeo, una foto o un texto?</summary>
          <div class="importar__extra">
            <label class="field"><span>Sube una foto <small>una captura, la página de un libro, la receta escrita a mano…</small></span>
              <input type="file" name="foto" accept="image/*"></label>
            <label class="field"><span>Sube el vídeo <small>hasta 50 MB; la IA lo ve y lo escucha, y se guarda con la receta</small></span>
              <input type="file" name="video" accept="video/*"></label>
            <label class="field"><span>O pega el texto <small>lo que dice el vídeo, un comentario, tus notas…</small></span>
              <textarea name="texto" rows="4"></textarea></label>
          </div>
        </details>
      </form>
      <p class="importar__estado" id="estadoImport" role="status"></p>
    </section>`}

    <form id="fReceta" class="form wrap wrap--narrow" novalidate>
      <div class="form__foto">
        <label class="foto-drop" for="inFoto">
          <span id="fotoPrev">${x.foto_url ? `<img src="${esc(x.foto_url)}" alt="" width="800" height="600">` : 'Añadir foto'}</span>
        </label>
        <input id="inFoto" type="file" accept="image/*" hidden>
        <div class="form__foto-acciones">
          <button class="btn btn--danger" type="button" id="quitarFoto" ${x.foto_url ? '' : 'hidden'}>Quitar foto</button>
        </div>
        <div class="fotos-web" id="fotosWeb" hidden></div>
      </div>

      <label class="field"><span>Nombre</span>
        <input name="titulo" required value="${esc(x.titulo)}" placeholder="Pollo al limón"></label>
      <label class="field"><span>Descripción corta</span>
        <input name="descripcion" value="${esc(x.descripcion)}" placeholder="Una frase para recordarla"></label>

      <fieldset class="field"><legend>Momento del día</legend>${radios('momento', MOMENTOS, x.momento)}</fieldset>
      <fieldset class="field"><legend>Tipo</legend>${radios('tipo', TIPOS, x.tipo)}</fieldset>

      <div class="field-row">
        <label class="field"><span>Minutos</span><input name="tiempo_min" type="number" min="1" inputmode="numeric" value="${esc(x.tiempo_min)}"></label>
        <label class="field"><span>Raciones</span><input name="raciones" type="number" min="1" inputmode="numeric" value="${esc(x.raciones)}"></label>
      </div>
      <div class="field-row">
        <label class="field"><span>Kcal <small>por ración</small></span><input name="kcal" type="number" min="0" inputmode="numeric" value="${esc(x.kcal)}"></label>
        <label class="field"><span>Proteína <small>g por ración</small></span><input name="proteinas" type="number" min="0" inputmode="numeric" value="${esc(x.proteinas)}"></label>
      </div>

      <label class="field"><span>Etiquetas <small>separadas por comas</small></span>
        <input name="etiquetas" value="${esc((x.etiquetas ?? []).join(', '))}" placeholder="pollo, airfryer, táper" autocapitalize="none"></label>

      <label class="field"><span>Ingredientes <small>uno por línea</small></span>
        <textarea name="ingredientes" rows="7" required>${esc(x.ingredientes.join('\n'))}</textarea></label>
      <label class="field"><span>Pasos <small>uno por línea</small></span>
        <textarea name="pasos" rows="8" required>${esc(x.pasos.join('\n'))}</textarea></label>

      <label class="field"><span>Enlace original <small>vídeo o web, opcional</small></span>
        <input name="video_url" type="url" value="${esc(x.video_url)}" placeholder="https://…"></label>
      <input name="autor_video" type="hidden" value="${esc(x.autor_video)}">

      <p class="form__error" id="formError" role="alert"></p>
      <div class="form__acciones">
        <a class="btn btn--secondary" href="${r ? `#/receta/${esc(r.id)}` : '#/cocina'}">Cancelar</a>
        <button class="btn btn--primary" type="submit">Guardar receta</button>
      </div>
    </form>`;

  const f = document.getElementById('fReceta');
  const prev = document.getElementById('fotoPrev');
  const quitar = document.getElementById('quitarFoto');
  const ponerFoto = blob => {
    fotoNueva = blob; fotoUrl = null;
    prev.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="" width="800" height="600">`;
    quitar.hidden = false;
  };
  const ponerUrl = u => {
    fotoUrl = u; fotoNueva = null;
    prev.innerHTML = u ? `<img src="${esc(u)}" alt="" width="800" height="600">` : 'Añadir foto';
    quitar.hidden = !u;
  };
  quitar.addEventListener('click', () => ponerUrl(''));

  document.getElementById('inFoto').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (file) ponerFoto(await store.resizeImage(file));
  });

  const web = document.getElementById('fotosWeb');
  // La imagen que trae una receta importada solo se usa si el usuario la toca.
  const sugerirFoto = (src, usar) => {
    web.hidden = false;
    web.innerHTML = `<p>La receta trae una imagen. Tócala si quieres usarla como foto.</p>
      <div class="fotos-web__grid"><button type="button" id="usarSugerida" aria-label="Usar esta imagen"><img src="${esc(src)}" alt="" width="800" height="600"></button></div>`;
    document.getElementById('usarSugerida').addEventListener('click', () => { usar(); web.hidden = true; });
  };

  const yaGuardada = u => u && todas.find(y => y.video_url && claveEnlace(y.video_url) === claveEnlace(u));

  document.getElementById('fImportar')?.addEventListener('submit', async e => {
    e.preventDefault();
    const fi = e.target, btn = fi.querySelector('button'), estado = document.getElementById('estadoImport');
    const url = fi.url.value.trim(), texto = fi.texto.value.trim(), archivo = fi.video.files[0], imagenSubida = fi.foto.files[0];
    estado.className = 'importar__estado';
    if (!url && !texto && !archivo && !imagenSubida) {
      estado.textContent = 'Pega un enlace, sube un vídeo o una foto, o escribe el texto de la receta.';
      return estado.classList.add('importar__estado--error');
    }
    if (archivo?.size > 50e6) {
      estado.textContent = 'El vídeo pesa más de 50 MB. Recórtalo o grábalo en menor calidad.';
      return estado.classList.add('importar__estado--error');
    }
    const antes = yaGuardada(url);
    if (antes && !confirm(`Ya tienes «${antes.titulo}» guardada de este enlace. ¿Importarla otra vez?`)) {
      location.hash = `#/receta/${antes.id}`;
      return;
    }
    btn.disabled = true;
    let video = '';
    try {
      estado.textContent = archivo ? 'Subiendo el vídeo…' : 'Leyendo y preparando la receta…';
      // ponytail: si subes un vídeo y luego no guardas la receta, se queda en el bucket sin dueño.
      // Limpiar huérfanos si algún día el espacio aprieta (1 GB gratis).
      video = archivo ? await store.subirVideo(archivo) : '';
      if (archivo) estado.textContent = 'Viendo el vídeo… puede tardar hasta un minuto.';
      // La foto va reducida (1400 px, JPEG): así cabe de sobra en el límite de 4,5 MB de Vercel.
      const fotoReducida = imagenSubida ? await store.resizeImage(imagenSubida) : null;
      const foto = fotoReducida ? await store.blobToDataURL(fotoReducida) : '';
      const d = await store.importar({ url, texto, video, foto, etiquetas: usadas });
      fuente = { fuente_texto: d.fuente_texto ?? '', video_archivo: video };
      const set = (k, v) => { if (v != null && v !== '') f.elements[k].value = v; };
      set('titulo', d.titulo); set('descripcion', d.descripcion);
      set('tiempo_min', d.tiempo_min); set('raciones', d.raciones);
      set('kcal', d.kcal); set('proteinas', d.proteinas);
      set('ingredientes', d.ingredientes?.join('\n')); set('pasos', d.pasos?.join('\n'));
      set('etiquetas', d.etiquetas?.join(', '));
      set('video_url', d.video_url); set('autor_video', d.autor_video);
      if (MOMENTOS.includes(d.momento)) f.elements.momento.value = d.momento;
      if (TIPOS.includes(d.tipo)) f.elements.tipo.value = d.tipo;
      try {
        const blob = d.imagen ? await store.resizeImage(await store.dataURLToBlob(d.imagen))
          : archivo ? await store.resizeImage(await fotograma(archivo)) : fotoReducida;
        if (blob) sugerirFoto(URL.createObjectURL(blob), () => ponerFoto(blob));
      } catch { /* sin imagen legible: se puede subir una foto a mano */ }
      // Un enlace corto (vm.tiktok.com/…) solo se sabe que está repetido después de resolverlo.
      const repetida = !antes && yaGuardada(d.video_url);
      const aviso = [repetida && `Ojo: ya tenías «${repetida.titulo}» de este vídeo.`, d.nota].filter(Boolean).join(' ');
      estado.textContent = aviso || 'Listo. Revisa los datos y guarda.';
      estado.classList.add(aviso ? 'importar__estado--aviso' : 'importar__estado--ok');
    } catch (err) {
      if (video) store.borrarVideo(video);
      estado.textContent = err.message;
      estado.classList.add(err.codigo === 'subir_video' ? 'importar__estado--aviso' : 'importar__estado--error');
      // El enlace no se puede leer (TikTok, Instagram): se queda puesto y se pide el vídeo.
      if (err.codigo === 'subir_video') {
        fi.querySelector('details').open = true;
        fi.video.focus();
      }
    } finally {
      btn.disabled = false;
    }
  });
  // Elegir el vídeo o la foto ya es decir "impórtalo": no hace falta volver a pulsar el botón.
  for (const campo of ['video', 'foto']) {
    document.getElementById('fImportar')?.[campo].addEventListener('change', e => {
      if (e.target.files[0]) e.target.form.requestSubmit();
    });
  }

  f.addEventListener('submit', async e => {
    e.preventDefault();
    const err = document.getElementById('formError');
    if (!f.checkValidity()) {
      err.textContent = 'Faltan el nombre, los ingredientes o los pasos.';
      f.querySelector(':invalid')?.focus();
      return;
    }
    const d = Object.fromEntries(new FormData(f));
    const lineas = s => s.split('\n').map(l => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    const receta = {
      ...(r ?? {}), ...fuente,
      titulo: d.titulo.trim(), descripcion: d.descripcion.trim(),
      momento: d.momento, tipo: d.tipo,
      tiempo_min: +d.tiempo_min || null, raciones: +d.raciones || null,
      kcal: d.kcal === '' ? null : Math.round(+d.kcal), proteinas: d.proteinas === '' ? null : Math.round(+d.proteinas),
      etiquetas: [...new Set(d.etiquetas.split(',').map(s => s.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))],
      ingredientes: lineas(d.ingredientes), pasos: lineas(d.pasos),
      video_url: d.video_url.trim(), autor_video: d.autor_video,
      foto_url: fotoUrl ?? r?.foto_url ?? '',
    };
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const nuevoId = await store.save(receta, fotoNueva);
      toast('Receta guardada');
      location.hash = `#/receta/${nuevoId}`;
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false;
    }
  });

  // Llega compartido desde otra app (Android, vía sw.js) o desde el Atajo de iOS (?url=…): importa sin más clics.
  const compartido = q.get('compartido') ? await recogerCompartido() : { url: q.get('url'), texto: q.get('texto') };
  if (!r && (compartido.url || compartido.texto || compartido.video)) {
    const fi = document.getElementById('fImportar');
    fi.url.value = compartido.url ?? '';
    fi.texto.value = compartido.texto ?? '';
    if (compartido.video) {
      const dt = new DataTransfer();
      dt.items.add(compartido.video);
      fi.video.files = dt.files;
    }
    fi.querySelector('details').open = !!(compartido.texto || compartido.video);
    history.replaceState(null, '', '#/nueva');
    fi.requestSubmit();
  }
}

// sw.js deja lo que se comparte con Órbita (enlace, texto y/o el propio vídeo) en la caché.
// Se recoge una sola vez y se borra.
async function recogerCompartido() {
  const datos = await caches.match('compartido/datos');
  if (!datos) return {};
  const { title, text, url } = await datos.json();
  const v = await caches.match('compartido/video');
  const video = v && new File([await v.blob()], decodeURIComponent(v.headers.get('X-Nombre') || 'video.mp4'), { type: v.headers.get('Content-Type') || 'video/mp4' });
  for (const k of await caches.keys()) {
    const c = await caches.open(k);
    await Promise.all([c.delete('compartido/datos'), c.delete('compartido/video')]);
  }
  // TikTok manda el enlace dentro de "text"; Instagram, en "url" o en "text" según la versión.
  const texto = [title, text].filter(Boolean).join('\n');
  const enlace = url || primerEnlace(texto);
  return { url: enlace, texto: enlace ? '' : texto, video };
}

/* ---------- semana: plan y registro ---------- */

const rangoSemana = lunes => {
  const domingo = sumarDias(lunes, 6);
  return aFecha(lunes).getMonth() === aFecha(domingo).getMonth()
    ? `${aFecha(lunes).getDate()} – ${fechaCorta(domingo)}`
    : `${fechaCorta(lunes)} – ${fechaCorta(domingo)}`;
};

const navSemana = (ruta, lunes) => `
  <div class="semana__nav">
    <a class="btn btn--secondary btn--icono" href="#/${ruta}?d=${sumarDias(lunes, -7)}" aria-label="Semana anterior">‹</a>
    <span class="semana__rango">${rangoSemana(lunes)}</span>
    <a class="btn btn--secondary btn--icono" href="#/${ruta}?d=${sumarDias(lunes, 7)}" aria-label="Semana siguiente">›</a>
    ${lunes !== lunesDe(hoy()) ? `<a class="link-more" href="#/${ruta}">Esta semana</a>` : ''}
  </div>`;

async function vistaSemana(q) {
  const lunes = semanaValida(q.get('d'));
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
  const [recetas, plan] = await Promise.all([store.list(), store.comidas(lunes, dias[6])]);
  const porId = new Map(recetas.map(r => [r.id, r]));
  const h = hoy();

  $app.innerHTML = `
    <section class="page-head wrap">
      <h1>Semana</h1>
      ${navSemana('semana', lunes)}
      <p class="semana__ayuda">Planifica lo que vas a comer y marca lo que ya has cocinado. «Rellenar huecos» propone comidas y cenas para los días que quedan, empezando por lo que hace más tiempo que no haces.</p>
      <div class="semana__acciones">
        <button class="btn btn--primary" type="button" id="rellenar">Rellenar huecos</button>
        <a class="btn btn--secondary" href="#/lista?d=${lunes}">Lista de la compra</a>
      </div>
    </section>

    <section class="semana wrap">${dias.map(d => `
      <article class="dia ${d === h ? 'dia--hoy' : ''} ${d < h ? 'dia--pasado' : ''}">
        <h2 class="dia__titulo">${cap(diaSemana(d))} <span>${aFecha(d).getDate()}</span>${d === h ? ' <em>Hoy</em>' : ''}</h2>
        ${MOMENTOS.map(m => `
        <div class="slot">
          <h3>${cap(m)}</h3>
          ${plan.filter(c => c.fecha === d && c.momento === m && porId.has(c.receta_id)).map(c => {
            const r = porId.get(c.receta_id);
            return `
          <div class="comida ${c.hecha ? 'comida--hecha' : ''}">
            <input type="checkbox" data-hecha="${esc(c.id)}" ${c.hecha ? 'checked' : ''} aria-label="${esc(r.titulo)} hecha">
            ${foto(r, 'comida__foto')}
            <a href="#/receta/${esc(r.id)}">${esc(r.titulo)}</a>
            <button type="button" class="comida__quitar" data-quitar="${esc(c.id)}" aria-label="Quitar ${esc(r.titulo)}">×</button>
          </div>`; }).join('')}
          <button type="button" class="slot__add" data-dia="${d}" data-momento="${m}" aria-label="Añadir ${m} el ${diaSemana(d)}">+ Añadir</button>
        </div>`).join('')}
      </article>`).join('')}
    </section>

    <dialog class="selector" id="selector" aria-labelledby="selTitulo">
      <form method="dialog" class="selector__head">
        <h2 id="selTitulo"></h2>
        <button class="selector__cerrar" aria-label="Cerrar">×</button>
      </form>
      <input class="search" type="search" placeholder="Buscar receta" id="selBuscar" aria-label="Buscar receta">
      <label class="selector__todas"><input type="checkbox" id="selTodas"> Ver también las de otros momentos</label>
      <div class="selector__lista" id="selLista"></div>
    </dialog>`;

  const repintar = () => vistaSemana(q);
  const dlg = document.getElementById('selector');
  let hueco = null;

  const pintarSelector = () => {
    const texto = normalizarTexto(document.getElementById('selBuscar').value);
    const todas = document.getElementById('selTodas').checked;
    const res = recetas.filter(r => (todas || r.momento === hueco.momento) && normalizarTexto(r.titulo).includes(texto));
    document.getElementById('selLista').innerHTML = res.length ? res.map(r => `
      <button type="button" class="selector__item" data-receta="${esc(r.id)}">
        ${foto(r, 'comida__foto')}<span>${esc(r.titulo)}</span><span class="chip chip--${r.tipo}">${ETIQUETA_TIPO[r.tipo]}</span>
      </button>`).join('')
      : `<p class="grid__empty">No hay recetas${todas ? '' : ` de ${hueco.momento}`}. ${todas ? '' : 'Marca «Ver también las de otros momentos».'}</p>`;
  };

  $app.addEventListener('click', async function clic(e) {
    if (!document.body.contains(dlg)) return $app.removeEventListener('click', clic);
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.dia) {
      hueco = { fecha: t.dataset.dia, momento: t.dataset.momento };
      document.getElementById('selTitulo').textContent = `${cap(hueco.momento)} del ${diaSemana(hueco.fecha)} ${aFecha(hueco.fecha).getDate()}`;
      document.getElementById('selBuscar').value = '';
      pintarSelector();
      dlg.showModal();
    } else if (t.dataset.receta) {
      await store.addComida({ ...hueco, receta_id: t.dataset.receta, hecha: hueco.fecha < h });
      dlg.close();
      repintar();
    } else if (t.dataset.quitar) {
      await store.removeComida(t.dataset.quitar);
      repintar();
    }
  });
  $app.querySelectorAll('[data-hecha]').forEach(c => c.addEventListener('change', async () => {
    await store.updateComida(c.dataset.hecha, { hecha: c.checked });
    c.closest('.comida').classList.toggle('comida--hecha', c.checked);
  }));
  document.getElementById('selBuscar').addEventListener('input', pintarSelector);
  document.getElementById('selTodas').addEventListener('change', pintarSelector);

  document.getElementById('rellenar').addEventListener('click', async e => {
    e.target.disabled = true;
    const n = await rellenarHuecos(dias.filter(d => d >= h), recetas, plan);
    toast(n ? `${n === 1 ? 'Añadida 1 comida' : `Añadidas ${n} comidas`}. Cámbialas a tu gusto.` : 'No quedan huecos de comida o cena, o faltan recetas para ellos.');
    repintar();
  });
}

// Rellena las comidas y cenas vacías. Primero las recetas que nunca has hecho o que hace más
// tiempo que no haces; no repite en la semana salvo que no queden más.
async function rellenarHuecos(dias, recetas, plan) {
  const ultima = new Map();
  for (const c of await store.comidas()) if ((ultima.get(c.receta_id) ?? '') < c.fecha) ultima.set(c.receta_id, c.fecha);
  const usadas = new Set(plan.map(c => c.receta_id));
  let n = 0;
  for (const fecha of dias) {
    for (const momento of ['comida', 'cena']) {
      if (plan.some(c => c.fecha === fecha && c.momento === momento)) continue;
      const delDia = new Set(plan.filter(c => c.fecha === fecha).map(c => c.receta_id));
      const deMomento = recetas.filter(r => r.momento === momento && !delDia.has(r.id));
      // Si no hay recetas de cena, vale una de comida (y al revés).
      const base = deMomento.length ? deMomento : recetas.filter(r => ['comida', 'cena'].includes(r.momento) && !delDia.has(r.id));
      const nuevas = base.filter(r => !usadas.has(r.id));
      const opciones = (nuevas.length ? nuevas : base)
        .map(r => [Math.random(), r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r) // barajar para desempatar
        .sort((a, b) => (ultima.get(a.id) ?? '').localeCompare(ultima.get(b.id) ?? ''));
      if (!opciones.length) continue;
      const c = { fecha, momento, receta_id: opciones[0].id, hecha: false };
      await store.addComida(c);
      plan.push(c);
      usadas.add(c.receta_id);
      n++;
    }
  }
  return n;
}

/* ---------- lista de la compra (guardada en Supabase: la misma en el móvil y en el ordenador) ---------- */

async function vistaLista(q) {
  const lunes = semanaValida(q.get('d'));
  const h = hoy();
  const [recetas, plan, lista, movs, cuentas] = await Promise.all([
    store.list(), store.comidas(lunes, sumarDias(lunes, 6)), store.getLista(),
    store.filas('movimientos', 'fecha').catch(() => []), store.filas('cuentas').catch(() => []),
  ]);
  // Lo que cuesta comer: lo apuntado en «súper» esta semana (desde aquí con «He pagado», o a mano).
  const superSemana = movs.filter(m => m.tipo === 'gasto' && m.categoria === 'súper' && m.fecha >= lunes && m.fecha <= sumarDias(lunes, 6))
    .reduce((s, m) => s + Number(m.importe), 0);
  const despensa = lista.despensa ?? [];
  const porId = new Map(recetas.map(r => [r.id, r]));
  // Lo planificado que aún no has cocinado, más las recetas sueltas.
  const planificadas = plan.filter(c => !c.hecha && c.fecha >= h && porId.has(c.receta_id)).map(c => porId.get(c.receta_id));
  const extras = lista.extras.map(id => porId.get(id)).filter(Boolean);
  const incluidas = [...planificadas, ...extras];
  // 0 = cantidades tal cual vienen en cada receta; N = cada comida escalada a N personas.
  const personas = lista.personas;
  const factor = r => (personas && r.raciones ? personas / r.raciones : 1);
  const todos = juntarIngredientes(incluidas.flatMap(r => r.ingredientes.map(texto => ({ texto, receta: r.titulo, factor: factor(r) }))));
  const items = todos.filter(it => !enDespensa(it.texto, despensa));
  const enCasa = todos.filter(it => enDespensa(it.texto, despensa));

  const marcados = new Set(lista.marcados[lunes] ?? []);
  const resumen = [...new Set(planificadas)];
  // Se guardan las marcas de esta semana y de las cuatro anteriores; las viejas se descartan.
  const guardarMarcados = () => {
    const desde = sumarDias(lunesDe(h), -28);
    const recientes = Object.entries(lista.marcados).filter(([k]) => k >= desde && k !== lunes);
    lista.marcados = Object.fromEntries([...recientes, [lunes, [...marcados]]]);
    return store.saveLista({ marcados: lista.marcados });
  };

  $app.innerHTML = `
    <section class="page-head wrap wrap--narrow">
      <h1>Lista de la compra</h1>
      ${navSemana('lista', lunes)}
      <p class="semana__ayuda">Los ingredientes de lo que tienes planificado y aún no has cocinado esta semana, más las recetas que añadas sueltas. Los repetidos se suman.</p>
    </section>

    <section class="lista wrap wrap--narrow">${incluidas.length ? `
      <div class="lista__personas">
        <label for="personas">Cantidades para</label>
        <select id="personas">
          <option value="0">lo que diga cada receta</option>
          ${[1, 2, 3, 4, 5, 6, 8].map(n => `<option value="${n}" ${n === personas ? 'selected' : ''}>${n} ${n === 1 ? 'persona' : 'personas'} por comida</option>`).join('')}
        </select>
        ${personas && incluidas.some(r => !r.raciones) ? '<p>Las recetas que no dicen para cuántas raciones son se quedan como están.</p>' : ''}
      </div>
      <div class="lista__origen">
        ${resumen.length ? `<p><strong>De la semana:</strong> ${resumen.map(r => esc(r.titulo)).join(', ')}.</p>` : ''}
        ${extras.length ? `<p><strong>Sueltas:</strong></p>
        <div class="chips">${extras.map(r => `
          <span class="chip chip--quitable">${esc(r.titulo)}
            <button type="button" data-quitar-extra="${esc(r.id)}" aria-label="Quitar ${esc(r.titulo)} de la lista">×</button></span>`).join('')}
        </div>` : ''}
      </div>
      <div class="ingredientes">
        <ul>${items.map(it => `
          <li><label><input type="checkbox" data-clave="${esc(it.clave)}" ${marcados.has(it.clave) ? 'checked' : ''}>
            <span>${esc(it.texto)}${it.recetas.length > 1 ? ` <small>${it.recetas.length} recetas</small>` : ''}</span></label>
            <button type="button" class="btn-texto" data-lo-tengo="${esc(leerIngrediente(it.texto)?.nombre ?? it.texto)}">Lo tengo</button></li>`).join('')}
        </ul>
        ${enCasa.length ? `<details class="lista__casa"><summary>Ya lo tienes en casa (${enCasa.length})</summary>
          <ul>${enCasa.map(it => `<li>${esc(it.texto)}</li>`).join('')}</ul></details>` : ''}
      </div>
      <div class="form__acciones">
        <button class="btn btn--primary" type="button" id="copiar">Copiar lo que falta</button>
      </div>
      <form class="bloque lista__pago" id="fPago">
        <h2>He pagado la compra</h2>
        <p class="bloque__sub">Se apunta en Dinero como «súper». ${superSemana ? `Esta semana llevas ${euros(superSemana)} en súper.` : ''}</p>
        <div class="alta">
          <input name="importe" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0,00" aria-label="Importe de la compra">
          ${cuentas.length ? `<select name="cuenta_id" aria-label="Cuenta">${cuentas.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select>` : ''}
          <button class="btn btn--secondary" type="submit">Apuntar</button>
        </div>
      </form>` : `
      <div class="empty">
        <h2>No hay nada que comprar.</h2>
        <p>Planifica comidas en la semana o pulsa «Añadir a la lista» en cualquier receta.</p>
        <a class="btn btn--primary" href="#/semana?d=${lunes}">Ir a la semana</a>
      </div>`}
    </section>

    <section class="wrap wrap--narrow">
      <form class="bloque" id="fDespensa">
        <h2>En casa</h2>
        <p class="bloque__sub">Lo que ya tienes: no sale en la lista y sirve para «Qué cocino con lo que tengo».</p>
        ${despensa.length ? `<div class="chips">${despensa.map((d, i) => `
          <span class="chip chip--quitable">${esc(d)}<button type="button" data-quitar-despensa="${i}" aria-label="Quitar ${esc(d)}">×</button></span>`).join('')}</div>` : ''}
        <div class="alta">
          <input name="cosas" required placeholder="arroz, aceite, huevos…" aria-label="Lo que tienes en casa" autocomplete="off">
          <button class="btn btn--secondary" type="submit">Añadir</button>
        </div>
        ${despensa.length ? `<a class="link-more" href="#/explorar?tengo=${encodeURIComponent(despensa.join(', '))}">Qué cocino con esto</a>` : ''}
      </form>
    </section>`;

  const guardarDespensa = async nueva => {
    await store.saveLista({ despensa: [...new Set(nueva.map(d => d.trim().toLowerCase()).filter(Boolean))] });
    vistaLista(q);
  };
  document.getElementById('fDespensa').addEventListener('submit', async e => {
    e.preventDefault();
    try { await guardarDespensa([...despensa, ...e.target.cosas.value.split(',')]); } catch (err) { toast(`No se ha guardado: ${err.message}`); }
  });
  // Cada botón lleva su evento (como el resto de esta vista): $app sobrevive entre vistas y acumularía.
  $app.querySelectorAll('[data-lo-tengo], [data-quitar-despensa]').forEach(b => b.addEventListener('click', async () => {
    try {
      if (b.dataset.loTengo) await guardarDespensa([...despensa, b.dataset.loTengo]);
      else await guardarDespensa(despensa.filter((_, i) => i !== Number(b.dataset.quitarDespensa)));
    } catch (err) { toast(`No se ha guardado: ${err.message}`); }
  }));
  document.getElementById('fPago')?.addEventListener('submit', async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    try {
      await store.guardarFila('movimientos', {
        tipo: 'gasto', importe: Math.round(+d.importe * 100) / 100, fecha: h, categoria: 'súper', concepto: 'Compra de la semana',
        ...(d.cuenta_id && { cuenta_id: d.cuenta_id }),
      });
      toast(`Apuntado en Dinero: ${euros(+d.importe)} de súper`);
      vistaLista(q);
    } catch (err) { toast(`No se ha guardado: ${err.message}`); }
  });

  $app.querySelectorAll('[data-clave]').forEach(c => c.addEventListener('change', () => {
    c.checked ? marcados.add(c.dataset.clave) : marcados.delete(c.dataset.clave);
    guardarMarcados().catch(err => toast(`No se ha guardado: ${err.message}`));
  }));
  document.getElementById('personas')?.addEventListener('change', async e => {
    await store.saveLista({ personas: Number(e.target.value) });
    vistaLista(q);
  });
  $app.querySelectorAll('[data-quitar-extra]').forEach(b => b.addEventListener('click', async () => {
    await store.saveLista({ extras: lista.extras.filter(id => id !== b.dataset.quitarExtra) });
    vistaLista(q);
  }));
  document.getElementById('copiar')?.addEventListener('click', async () => {
    const faltan = items.filter(it => !marcados.has(it.clave)).map(it => `- ${it.texto}`);
    try {
      await navigator.clipboard.writeText(`Lista de la compra (${rangoSemana(lunes)})\n${faltan.join('\n')}`);
      toast('Lista copiada. Pégala donde quieras.');
    } catch {
      toast('El navegador no ha dejado copiar. Selecciona la lista a mano.');
    }
  });
}

/* ---------- cuenta ---------- */

function vistaEntrar() {
  $app.innerHTML = `
    <section class="auth wrap">
      <h1>Entra en Órbita.</h1>
      <p>Tu día, tu dinero, tu salud y tu recetario. Y Jarvis.</p>
      <form id="fEntrar" class="auth__form auth__form--cuenta">
        <input type="email" name="email" required placeholder="tu@correo.com" autocomplete="email" aria-label="Correo">
        <input type="password" name="password" required placeholder="Contraseña" autocomplete="current-password" aria-label="Contraseña">
        <button class="btn btn--primary" type="submit">Entrar</button>
      </form>
      <p class="importar__estado" id="estadoEntrar" role="status"></p>
    </section>`;
  document.getElementById('fEntrar').addEventListener('submit', async e => {
    e.preventDefault();
    const est = document.getElementById('estadoEntrar');
    const { email, password } = Object.fromEntries(new FormData(e.target));
    est.className = 'importar__estado';
    try {
      await store.entrar(email, password);
    } catch (err) {
      est.textContent = err.message;
      est.classList.add('importar__estado--error');
    }
  });
}

function vistaNoEncontrada() {
  $app.innerHTML = `
    <section class="empty wrap">
      <h1>Esta receta no existe.</h1>
      <p>Puede que se haya eliminado.</p>
      <a class="btn btn--primary" href="#/explorar">Ver mis recetas</a>
    </section>`;
}

/* ---------- router ---------- */

async function router() {
  const [path, qs] = location.hash.slice(1).split('?');
  const partes = (path || '/').split('/').filter(Boolean);
  const q = new URLSearchParams(qs);
  const seccion = partes[0] === 'editar' ? 'nueva' : partes[0] === 'receta' ? 'explorar' : partes[0] ?? 'hoy';
  const cocina = ['cocina', 'explorar', 'semana', 'lista', 'nueva'].includes(seccion);
  document.title = 'Órbita';
  // Menú principal y pestañas: la sección; submenú de cocina: la página dentro de cocina.
  document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav === (cocina ? 'cocina' : seccion)));
  document.querySelectorAll('[data-sub]').forEach(a => a.toggleAttribute('aria-current', a.dataset.sub === seccion));
  document.getElementById('subnav').hidden = !usuario || !cocina;
  jarvis.mostrarOrbe(!!usuario && seccion !== 'jarvis');
  pantallaEncendida(false);

  try {
    // Todo es privado: sin sesión solo se ve la pantalla de entrar.
    if (!usuario) return vistaEntrar();
    switch (partes[0]) {
      case undefined: await vida.vistaHoy(q); break;
      case 'dinero': await vida.vistaDinero(q); break;
      case 'dia': await vida.vistaDia(q); break;
      case 'salud': await vida.vistaSalud(q); break;
      case 'revision': await vistaRevision(q); break;
      case 'jarvis': await jarvis.vistaJarvis(q); break;
      case 'cocina': await vistaInicio(); break;
      case 'semana': await vistaSemana(q); break;
      case 'lista': await vistaLista(q); break;
      case 'explorar': await vistaExplorar(q); break;
      case 'receta': await vistaReceta(partes[1]); break;
      case 'nueva': await vistaFormulario(null, q); break;
      case 'editar': await vistaFormulario(partes[1]); break;
      case 'entrar': location.hash = '#/'; break;
      default: vistaNoEncontrada();
    }
  } catch (err) {
    console.error(err);
    // Lo más probable con el panel de vida recién instalado: falta ejecutar supabase/schema.sql.
    const sinTabla = /relation|does not exist|schema cache/i.test(err.message);
    $app.innerHTML = `<section class="empty wrap"><h1>No se ha podido cargar.</h1><p>${esc(err.message)}</p>
      ${sinTabla ? '<p>Ejecuta de nuevo <code>supabase/schema.sql</code> en Supabase (SQL Editor) para crear las tablas nuevas.</p>' : ''}</section>`;
  }
  window.scrollTo(0, 0);
}

function pintarAuth() {
  $auth.hidden = !usuario;
  $auth.textContent = 'Salir';
  $auth.title = usuario ? `Salir de ${usuario.email}` : '';
}

$auth.addEventListener('click', async () => {
  await store.salir();
  toast('Sesión cerrada');
});

// Instalada como app (pantalla de inicio): barra de pestañas abajo en vez del menú de arriba.
document.documentElement.classList.toggle('app', matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);

usuario = await store.user();
store.onAuth(u => {
  const cambio = !!u !== !!usuario;
  usuario = u; pintarAuth();
  if (cambio) router();
});
pintarAuth();
window.addEventListener('hashchange', router);
window.addEventListener('offline', () => toast('Sin conexión: verás lo último que se cargó.'));
router();
// Instalable como app y disponible sin conexión (solo en https o localhost).
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(err => console.warn('Sin modo offline:', err));
