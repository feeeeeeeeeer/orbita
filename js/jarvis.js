// Jarvis: asistente con voz que conoce tus datos (dinero, tareas, hábitos, salud y recetas) y actúa.
// El navegador le manda a /api/ia un resumen de tus datos; la IA contesta y propone acciones, que se
// validan aquí (calculos.js → limpiarAccion) y se guardan con tu sesión, como si las hicieras a mano.
// La conversación se queda en este navegador.
import * as store from './store.js';
import { esc, toast, hoy, sumarDias, lunesDe, diaSemana, euros, numero, formatear } from './util.js';
import { mesDe, resumenMeses, gastosPorCategoria, tocaHabito, racha, necesidades, limpiarAccion } from './calculos.js';

const $app = document.getElementById('app');
const CLAVE = 'orbita.jarvis';
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// Historial de la versión anterior (una sola conversación): solo se lee para migrarlo.
const leerHistorial = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) ?? []; } catch { return []; } };
const vozActiva = () => { try { return localStorage.getItem(`${CLAVE}.voz`) === '1'; } catch { return false; } };

export function mostrarOrbe(on) {
  document.getElementById('orbe').hidden = !on;
}

// Ctrl/⌘ + J abre Jarvis desde cualquier página.
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j' && !document.getElementById('orbe').hidden) {
    e.preventDefault();
    location.hash = '#/jarvis';
  }
});

/* ---------- contexto: lo que Jarvis sabe de ti ---------- */

// El recetario es lo que más pesa del contexto: solo va si se habla de comer (o del menú). Así cada
// mensaje gasta menos de la cuota gratuita de la IA, que también cuenta palabras por minuto.
const DE_COMIDA = /com[eií]|cen[ao]|desayun|merend|receta|men[uú]|plato|cocin|hambre|kcal|calor[ií]|dieta|planific/i;

async function contexto(charla = '') {
  const h = hoy();
  const [tareas, habitos, movs, dias, ingestas, entrenos, perfil, recetas, comidas] = await Promise.all([
    store.filas('tareas'), store.filas('habitos'), store.filas('movimientos', 'fecha'), store.filas('dias', 'fecha'),
    store.filas('ingestas'), store.filas('entrenos'), store.getPerfil(), store.list(), store.comidas(),
  ]);
  const mes = mesDe(h);
  const meses = resumenMeses(movs, mes, 6);
  const n = necesidades(perfil);
  const delDia = (xs, d = h) => xs.filter(x => x.fecha === d);
  const ultimaVez = new Map();
  for (const c of comidas) if (c.hecha && (ultimaVez.get(c.receta_id) ?? '') < c.fecha) ultimaVez.set(c.receta_id, c.fecha);
  const porId = new Map(recetas.map(r => [r.id, r.titulo]));
  const lunes = lunesDe(h);
  const diaHoy = delDia(dias)[0] ?? {};

  return {
    hoy: h, dia_semana: diaSemana(h), hora: new Date().toTimeString().slice(0, 5), nombre: perfil.nombre || null,
    tareas: tareas.filter(t => t.fecha === h || (!t.hecha && (!t.fecha || t.fecha <= sumarDias(h, 14)))).slice(0, 80)
      .map(({ id, titulo, fecha, hora, hecha, importante }) => ({ id, titulo, fecha, hora, hecha, importante })),
    habitos: habitos.map(x => ({ id: x.id, nombre: x.nombre, momento: x.momento, toca_hoy: tocaHabito(x, h), hecho_hoy: !!x.hechos?.includes(h), racha: racha(x, h) })),
    dinero: {
      ...meses.at(-1), presupuesto: perfil.presupuesto ?? null,
      gastos_por_categoria: gastosPorCategoria(movs, mes),
      meses_anteriores: meses.slice(0, -1),
      categorias_usadas: [...new Set(movs.map(m => m.categoria))],
      ultimos: movs.slice(-20).map(({ fecha, tipo, importe, categoria, concepto }) => ({ fecha, tipo, importe: +importe, categoria, concepto })),
    },
    salud: {
      pasos_hoy: diaHoy.pasos ?? null, objetivo_pasos: perfil.objetivo_pasos ?? 10000,
      pasos_7_dias: Array.from({ length: 7 }, (_, i) => { const d = sumarDias(h, i - 6); return { fecha: d, pasos: delDia(dias, d)[0]?.pasos ?? null }; }),
      sueno_hoy: diaHoy.sueno ?? null, animo_hoy: diaHoy.animo ?? null,
      comidas_hoy: delDia(ingestas).map(({ momento, texto, kcal, proteinas }) => ({ momento, texto, kcal, proteinas })),
      objetivo_kcal: n?.kcal ?? null, objetivo_proteinas: n?.proteinas ?? null,
      entreno_hoy: delDia(entrenos).map(({ ejercicio, series, reps, kg, minutos }) => ({ ejercicio, series, reps, kg, minutos })),
      dias_con_entreno: [...new Set(entrenos.map(e => e.fecha))].slice(-7),
      perfil: perfil.altura ? { altura: perfil.altura, peso: perfil.peso, edad: perfil.edad, objetivo: perfil.objetivo, dias_gym: perfil.dias_gym } : null,
      rutina: perfil.rutina?.dias?.map(d => ({ nombre: d.nombre, ejercicios: d.ejercicios.map(x => `${x.nombre} ${x.series}×${x.reps}`) })) ?? null,
    },
    ...(DE_COMIDA.test(charla) && {
      recetas: recetas.slice(0, 300).map(r => ({ id: r.id, titulo: r.titulo, momento: r.momento, tipo: r.tipo, kcal: r.kcal ?? null, ultima_vez: ultimaVez.get(r.id) ?? null })),
    }),
    menu_semana: comidas.filter(c => c.fecha >= lunes && c.fecha <= sumarDias(lunes, 6) && porId.has(c.receta_id))
      .map(c => ({ fecha: c.fecha, momento: c.momento, receta: porId.get(c.receta_id), hecha: c.hecha })),
  };
}

/* ---------- acciones ---------- */

// Ejecuta las acciones válidas y devuelve una frase por cada una (lo hecho o lo que falló).
async function ejecutar(acciones) {
  const h = hoy();
  const hechos = [];
  let ir = null;
  for (const bruta of acciones ?? []) {
    const a = limpiarAccion(bruta, h);
    if (!a) continue;
    try {
      switch (a.tipo) {
        case 'gasto': case 'ingreso':
          await store.guardarFila('movimientos', { fecha: a.fecha, tipo: a.tipo, importe: a.importe, categoria: a.categoria, concepto: a.concepto });
          hechos.push(`${a.tipo === 'gasto' ? 'Gasto' : 'Ingreso'} de ${euros(a.importe)} en ${a.categoria}`);
          break;
        case 'tarea':
          await store.guardarFila('tareas', { fecha: a.fecha, titulo: a.titulo, hora: a.hora, importante: a.importante });
          hechos.push(`Tarea «${a.titulo}»${a.fecha !== h ? ` para el ${diaSemana(a.fecha)}` : ''}${a.hora ? ` a las ${a.hora}` : ''}`);
          break;
        case 'completar_tarea': {
          const t = (await store.filas('tareas')).find(x => x.id === a.id);
          if (!t) throw new Error('esa tarea ya no existe');
          await store.guardarFila('tareas', { ...t, hecha: true });
          hechos.push(`Hecha: «${t.titulo}»`);
          break;
        }
        case 'habito':
          await store.guardarFila('habitos', { nombre: a.nombre, momento: a.momento });
          hechos.push(`Hábito nuevo: «${a.nombre}»`);
          break;
        case 'marcar_habito': {
          const x = (await store.filas('habitos')).find(y => y.id === a.id);
          if (!x) throw new Error('ese hábito ya no existe');
          if (!x.hechos?.includes(a.fecha)) await store.guardarFila('habitos', { ...x, hechos: [...(x.hechos ?? []), a.fecha].sort() });
          hechos.push(`Hábito cumplido: «${x.nombre}»`);
          break;
        }
        case 'pasos':
          await store.guardarDia(a.fecha, { pasos: a.pasos });
          hechos.push(`${numero(a.pasos)} pasos apuntados`);
          break;
        case 'ejercicio':
          await store.guardarFila('entrenos', { fecha: a.fecha, ejercicio: a.ejercicio, series: a.series, reps: a.reps, kg: a.kg, minutos: a.minutos });
          hechos.push(`Entreno: ${a.ejercicio}`);
          break;
        case 'comida':
          await store.guardarFila('ingestas', { fecha: a.fecha, momento: a.momento, texto: a.texto, kcal: a.kcal, proteinas: a.proteinas });
          hechos.push(`Comida: ${a.texto}${a.kcal != null ? ` (${numero(a.kcal)} kcal)` : ''}`);
          break;
        case 'planificar_receta': {
          const r = await store.get(a.id);
          if (!r) throw new Error('esa receta no existe');
          await store.addComida({ fecha: a.fecha, momento: a.momento, receta_id: a.id, hecha: a.fecha < h });
          hechos.push(`«${r.titulo}» en el menú del ${diaSemana(a.fecha)} (${a.momento})`);
          break;
        }
        case 'ir':
          ir = a.ruta;
          break;
      }
    } catch (err) {
      hechos.push(`No he podido con «${a.tipo}»: ${err.message}`);
    }
  }
  return { hechos, ir };
}

/* ---------- voz ---------- */

// Lee en voz alta. Sin «forzar» solo habla si está activado «Leer en voz alta».
function hablar(texto, forzar = false) {
  if ((!forzar && !vozActiva()) || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = 'es-ES';
  u.voice = speechSynthesis.getVoices().find(v => v.lang === 'es-ES') ?? null;
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

/* ---------- conversaciones (varias, como en OpenJarvis) ---------- */

const CLAVE_CHATS = `${CLAVE}.chats`;

function leerChats() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_CHATS));
    if (guardado?.chats) return guardado;
  } catch { /* corrupto: se empieza de cero */ }
  // Migra el historial antiguo (una sola conversación) la primera vez.
  const viejo = leerHistorial();
  if (!viejo.length) return { activo: null, chats: {} };
  const id = nuevoId();
  return { activo: id, chats: { [id]: { id, titulo: tituloDe(viejo[0].texto), actualizado: Date.now(), mensajes: viejo } } };
}
function guardarChats(estado) {
  // ponytail: sin límite de conversaciones; recortar las más viejas si localStorage se llena
  for (const c of Object.values(estado.chats)) c.mensajes = c.mensajes.slice(-50);
  try { localStorage.setItem(CLAVE_CHATS, JSON.stringify(estado)); } catch { /* sin espacio */ }
}
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const tituloDe = t => (t.length > 40 ? `${t.slice(0, 40).trimEnd()}…` : t);

function haceCuanto(ms) {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'Ahora mismo';
  if (min < 60) return `Hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'Ayer' : `Hace ${d} días`;
}

/* ---------- iconos (Lucide, los mismos de OpenJarvis) ---------- */

const ICONOS = {
  panelIzq: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  panelDer: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>',
  mas: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  buscar: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  chispas: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  micro: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  enviar: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  copiar: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  fallo: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  voz: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  cerrar: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  papelera: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  almohadilla: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="M16 3l-2 18"/>',
  rayo: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  pulso: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
};
const ic = (n, t = 16) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[n]}</svg>`;

/* ---------- vista ---------- */

const SUGERENCIAS = [
  '¿Cómo voy este mes con el dinero?',
  'Organízame el día',
  '¿Qué ceno hoy?',
  'He gastado 23,50 € en el súper',
];

const saludo = () => {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
};

const tarjeta = h => {
  const fallo = h.startsWith('No he podido');
  return `<div class="oj-tool"><span class="oj-tool__icono${fallo ? ' oj-tool__icono--fallo' : ''}">${ic(fallo ? 'fallo' : 'ok', 13)}</span><span>${esc(h)}</span></div>`;
};

const mensaje = (m, i) => m.rol === 'yo'
  ? `<div class="oj-msg oj-msg--yo"><div class="oj-burbuja" dir="auto">${esc(m.texto)}</div></div>`
  : `<div class="oj-msg oj-msg--jarvis">
      ${m.hechos?.length ? `<div class="oj-tools">${m.hechos.map(tarjeta).join('')}</div>` : ''}
      <div class="oj-prosa" dir="auto">${formatear(m.texto)}</div>
      <div class="oj-pie">
        <button type="button" class="oj-icono" data-copiar="${i}" title="Copiar mensaje" aria-label="Copiar mensaje">${ic('copiar', 14)}</button>
        <button type="button" class="oj-icono" data-leer="${i}" title="Leer en voz alta" aria-label="Leer en voz alta">${ic('voz', 14)}</button>
      </div>
    </div>`;

const miniDato = (icono, etiqueta, valor, unidad = '') => `
  <div class="oj-dato">
    <div class="oj-dato__et">${ic(icono, 10)}<span>${etiqueta}</span></div>
    <div class="oj-dato__val">${valor}${unidad ? `<small>${unidad}</small>` : ''}</div>
  </div>`;

export async function vistaJarvis(q) {
  let estadoChats = leerChats();
  const sesion = { peticiones: 0, acciones: 0, latencia: null };
  let resumenHoy = null;
  let panelAbierto = (() => { try { return localStorage.getItem(`${CLAVE}.panel`) !== '0'; } catch { return true; } })() && innerWidth >= 1100;
  let lateralAbierto = innerWidth >= 900;
  let filtro = '';
  let ocupado = false;

  $app.innerHTML = `
    <div class="oj" id="oj">
      <div class="oj-fondo" aria-hidden="true"></div>
      <aside class="oj-lateral" id="ojLateral">
        <div class="oj-lateral__cab">
          <button type="button" class="oj-icono" id="ojCerrarLateral" title="Ocultar barra lateral" aria-label="Ocultar barra lateral">${ic('panelIzq', 18)}</button>
          <button type="button" class="oj-icono" id="ojNuevo" title="Nueva conversación" aria-label="Nueva conversación">${ic('mas', 18)}</button>
        </div>
        <div class="oj-modelo"><span class="oj-modelo__punto"></span><span>Jarvis · Gemini</span><kbd>⌘J</kbd></div>
        <label class="oj-buscar">${ic('buscar', 14)}<input type="search" id="ojBuscar" placeholder="Buscar conversaciones…" aria-label="Buscar conversaciones"></label>
        <div class="oj-lista" id="ojLista"></div>
        <div class="oj-lateral__pie">
          <label class="oj-ajuste"><span>${ic('voz', 16)} Leer en voz alta</span><input type="checkbox" id="voz" role="switch" ${vozActiva() ? 'checked' : ''}></label>
        </div>
      </aside>
      <div class="oj-velo" id="ojVelo" hidden></div>

      <section class="oj-centro">
        <div class="oj-barra">
          <button type="button" class="oj-icono" id="ojAbrirLateral" title="Mostrar barra lateral" aria-label="Mostrar barra lateral">${ic('panelIzq')}</button>
          <span class="oj-barra__estado" id="estado" role="status"></span>
          <button type="button" class="oj-icono" id="ojPanel" title="Panel del sistema (⌘I)" aria-label="Panel del sistema">${ic('panelDer')}</button>
        </div>
        <div class="oj-scroll" id="ojScroll"><div class="oj-mensajes" id="chat" aria-live="polite"></div></div>
        <form class="oj-entrada" id="fJarvis">
          <div class="oj-caja">
            <textarea name="mensaje" rows="1" placeholder="Escribe a Jarvis…" aria-label="Mensaje para Jarvis" autocomplete="off"></textarea>
            ${SR ? `<button type="button" class="oj-icono oj-micro" id="micro" aria-pressed="false" aria-label="Hablar" title="Hablar">${ic('micro')}</button>` : ''}
            <button type="submit" class="oj-enviar" id="ojEnviar" aria-label="Enviar" disabled>${ic('enviar')}</button>
          </div>
          <p class="oj-ayuda"><kbd>Intro</kbd> para enviar · <kbd>Mayús+Intro</kbd> nueva línea</p>
        </form>
      </section>

      <aside class="oj-sistema" id="ojSistema" aria-label="Sistema">
        <div class="oj-sistema__cab"><span>Sistema</span><button type="button" class="oj-icono" id="ojCerrarPanel" aria-label="Cerrar panel">${ic('cerrar')}</button></div>
        <div class="oj-sistema__cuerpo" id="ojSistemaCuerpo"></div>
      </aside>
    </div>`;

  const oj = document.getElementById('oj');
  const chat = document.getElementById('chat');
  const scroll = document.getElementById('ojScroll');
  const estado = document.getElementById('estado');
  const form = document.getElementById('fJarvis');
  const caja = form.mensaje;
  const btnEnviar = document.getElementById('ojEnviar');
  const lista = document.getElementById('ojLista');

  const activo = () => estadoChats.chats[estadoChats.activo] ?? null;
  const mensajes = () => activo()?.mensajes ?? [];

  const pintarLayout = () => {
    oj.classList.toggle('oj--sin-lateral', !lateralAbierto);
    oj.classList.toggle('oj--sin-panel', !panelAbierto);
    document.getElementById('ojVelo').hidden = !(lateralAbierto && innerWidth < 900);
  };

  const pintarLista = () => {
    const chats = Object.values(estadoChats.chats)
      .filter(c => !filtro || c.titulo.toLowerCase().includes(filtro))
      .sort((a, b) => b.actualizado - a.actualizado);
    lista.innerHTML = chats.length ? chats.map(c => `
      <div class="oj-conv"${c.id === estadoChats.activo ? ' aria-current="true"' : ''}>
        <button type="button" class="oj-conv__abrir" data-abrir="${c.id}">
          <span class="oj-conv__titulo">${esc(c.titulo)}</span>
          <span class="oj-conv__fecha">${haceCuanto(c.actualizado)}</span>
        </button>
        <button type="button" class="oj-icono oj-conv__borrar" data-borrar="${c.id}" title="Borrar" aria-label="Borrar «${esc(c.titulo)}»">${ic('papelera', 14)}</button>
      </div>`).join('')
      : `<p class="oj-lista__vacia">${filtro ? 'Nada coincide' : 'Aún no hay conversaciones'}</p>`;
  };

  const pintarChat = (pensando = false) => {
    const ms = mensajes();
    if (!ms.length && !pensando) {
      chat.innerHTML = `
        <div class="oj-vacio">
          <div class="oj-vacio__icono">${ic('chispas', 24)}</div>
          <h2>${saludo()}${resumenHoy?.nombre ? `, ${esc(resumenHoy.nombre)}` : ''}</h2>
          <p>Sé cómo van tu dinero, tus tareas, tus hábitos, tu salud y tu recetario. Pídeme que apunte algo, que te organice el día o qué cenar.</p>
          <div class="oj-vacio__acciones">${SUGERENCIAS.map(s => `<button type="button" class="oj-sugerencia" data-sugerencia="${esc(s)}">${ic('chispas', 14)}${esc(s)}</button>`).join('')}</div>
        </div>`;
      oj.classList.add('oj--vacio');
      return;
    }
    oj.classList.remove('oj--vacio');
    chat.innerHTML = ms.map(mensaje).join('')
      + (pensando ? '<div class="oj-puntos"><span></span><span></span><span></span><small>Pensando…</small></div>' : '');
    scroll.scrollTop = scroll.scrollHeight;
  };

  const pintarSistema = () => {
    const r = resumenHoy;
    document.getElementById('ojSistemaCuerpo').innerHTML = `
      <section><h4>Sesión</h4><div class="oj-rejilla">
        ${miniDato('almohadilla', 'Peticiones', sesion.peticiones)}
        ${miniDato('almohadilla', 'Acciones', sesion.acciones)}
        ${miniDato('pulso', 'Latencia', sesion.latencia == null ? '—' : (sesion.latencia / 1000).toFixed(1), sesion.latencia == null ? '' : 's')}
        ${miniDato('almohadilla', 'Mensajes', mensajes().length)}
      </div></section>
      ${r ? `
      <section><h4>Hoy</h4><div class="oj-rejilla">
        ${miniDato('check', 'Tareas pendientes', r.tareas)}
        ${miniDato('rayo', 'Hábitos', r.habitos)}
        ${miniDato('pulso', 'Pasos', r.pasos)}
        ${miniDato('rayo', 'Kcal', r.kcal)}
      </div></section>
      <section><h4>Dinero este mes</h4>
        <div class="oj-fila oj-fila--destacada"><span>Saldo</span><strong>${r.saldo}</strong></div>
        <div class="oj-fila"><span>Ingresos</span><code>${r.ingresos}</code></div>
        <div class="oj-fila"><span>Gastos</span><code>${r.gastos}</code></div>
        ${r.presupuesto ? `<div class="oj-fila"><span>Presupuesto</span><code>${r.presupuesto}</code></div>` : ''}
      </section>` : '<p class="oj-lista__vacia">Cargando tus datos…</p>'}`;
  };

  const ajustarAltura = () => {
    caja.style.height = 'auto';
    caja.style.height = `${Math.min(caja.scrollHeight, 200)}px`;
    btnEnviar.disabled = !caja.value.trim() || ocupado;
  };

  const abrirChat = id => {
    estadoChats.activo = id;
    guardarChats(estadoChats);
    if (innerWidth < 900) lateralAbierto = false;
    pintarLayout(); pintarLista(); pintarChat(); pintarSistema();
    caja.focus();
  };

  pintarLayout(); pintarLista(); pintarChat(); pintarSistema();

  // El resumen del panel «Sistema» sale del mismo contexto que ve Jarvis.
  const cargarResumen = async () => {
    try {
      const c = await contexto();
      const tocan = c.habitos.filter(x => x.toca_hoy);
      const kcal = c.salud.comidas_hoy.reduce((s, x) => s + (+x.kcal || 0), 0);
      resumenHoy = {
        nombre: c.nombre,
        tareas: c.tareas.filter(t => t.fecha === c.hoy && !t.hecha).length,
        habitos: `${tocan.filter(x => x.hecho_hoy).length}/${tocan.length}`,
        pasos: c.salud.pasos_hoy == null ? '—' : numero(c.salud.pasos_hoy),
        kcal: kcal ? numero(kcal) : '—',
        saldo: euros((c.dinero.ingresos ?? 0) - (c.dinero.gastos ?? 0)),
        ingresos: euros(c.dinero.ingresos ?? 0),
        gastos: euros(c.dinero.gastos ?? 0),
        presupuesto: c.dinero.presupuesto ? euros(c.dinero.presupuesto) : null,
      };
      pintarSistema();
      if (!mensajes().length) pintarChat();
    } catch {
      // Sin datos el chat sigue funcionando; el panel lo dice en vez de quedarse cargando.
      document.getElementById('ojSistemaCuerpo')?.querySelector('.oj-lista__vacia')?.replaceChildren('No he podido leer tus datos.');
    }
  };
  cargarResumen();

  async function enviar(texto) {
    texto = texto.trim();
    if (!texto || ocupado) return;
    ocupado = true;
    if (!activo()) {
      const id = nuevoId();
      estadoChats.chats[id] = { id, titulo: tituloDe(texto), actualizado: Date.now(), mensajes: [] };
      estadoChats.activo = id;
    }
    const conv = activo();
    conv.mensajes.push({ rol: 'yo', texto });
    conv.actualizado = Date.now();
    pintarChat(true); pintarLista();
    caja.value = '';
    ajustarAltura();
    estado.textContent = '';
    oj.classList.add('oj--pensando');
    const t0 = performance.now();
    try {
      // Lo último de la charla decide si hace falta el recetario («¿qué ceno?» → «¿y mañana?»).
      const charla = conv.mensajes.slice(-4).map(m => m.texto).join(' ');
      const r = await store.ia({ tarea: 'jarvis', mensaje: texto, historial: conv.mensajes.slice(-11, -1), contexto: await contexto(charla) });
      const { hechos, ir } = await ejecutar(r.acciones);
      sesion.peticiones++;
      sesion.acciones += hechos.filter(h => !h.startsWith('No he podido')).length;
      sesion.latencia = performance.now() - t0;
      conv.mensajes.push({ rol: 'jarvis', texto: r.respuesta, hechos });
      conv.actualizado = Date.now();
      guardarChats(estadoChats);
      pintarChat(); pintarLista(); pintarSistema();
      hablar(r.respuesta);
      if (hechos.length) cargarResumen();
      if (ir) setTimeout(() => { location.hash = `#${ir}`; }, 1200);
    } catch (err) {
      conv.mensajes.pop();
      if (!conv.mensajes.length) { delete estadoChats.chats[conv.id]; estadoChats.activo = null; }
      caja.value = texto;
      pintarChat(); pintarLista();
      estado.textContent = err.message;
    } finally {
      ocupado = false;
      oj.classList.remove('oj--pensando');
      ajustarAltura();
    }
  }

  form.addEventListener('submit', e => { e.preventDefault(); enviar(caja.value); });
  caja.addEventListener('input', ajustarAltura);
  // Intro envía; Mayúsculas + Intro hace un salto de línea.
  caja.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(caja.value); }
  });

  chat.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sugerencia) return enviar(b.dataset.sugerencia);
    const m = mensajes()[b.dataset.copiar ?? b.dataset.leer];
    if (!m) return;
    if (b.dataset.leer != null) return hablar(m.texto, true);
    navigator.clipboard?.writeText(m.texto).then(() => {
      b.innerHTML = ic('check', 14);
      setTimeout(() => { b.innerHTML = ic('copiar', 14); }, 2000);
    });
  });

  lista.addEventListener('click', e => {
    const borrar = e.target.closest('[data-borrar]')?.dataset.borrar;
    if (borrar) {
      if (!confirm('¿Borrar esta conversación?')) return;
      delete estadoChats.chats[borrar];
      if (estadoChats.activo === borrar) estadoChats.activo = null;
      guardarChats(estadoChats);
      pintarLista(); pintarChat(); pintarSistema();
      return;
    }
    const abrir = e.target.closest('[data-abrir]')?.dataset.abrir;
    if (abrir) abrirChat(abrir);
  });

  document.getElementById('ojBuscar').addEventListener('input', e => { filtro = e.target.value.trim().toLowerCase(); pintarLista(); });
  document.getElementById('ojNuevo').addEventListener('click', () => abrirChat(null));
  const alternarLateral = abierto => { lateralAbierto = abierto; pintarLayout(); };
  document.getElementById('ojCerrarLateral').addEventListener('click', () => alternarLateral(false));
  document.getElementById('ojAbrirLateral').addEventListener('click', () => alternarLateral(true));
  document.getElementById('ojVelo').addEventListener('click', () => alternarLateral(false));
  const alternarPanel = () => {
    panelAbierto = !panelAbierto;
    try { localStorage.setItem(`${CLAVE}.panel`, panelAbierto ? '1' : '0'); } catch { /* sin almacenamiento */ }
    pintarLayout();
  };
  document.getElementById('ojPanel').addEventListener('click', alternarPanel);
  document.getElementById('ojCerrarPanel').addEventListener('click', alternarPanel);
  // ⌘/Ctrl + I abre y cierra el panel del sistema, como en OpenJarvis. Se quita al salir de Jarvis.
  const atajo = e => {
    if (!document.body.contains(oj)) return document.removeEventListener('keydown', atajo);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); alternarPanel(); }
  };
  document.addEventListener('keydown', atajo);

  document.getElementById('voz').addEventListener('change', e => {
    try { localStorage.setItem(`${CLAVE}.voz`, e.target.checked ? '1' : '0'); } catch { /* sin almacenamiento */ }
    if (!e.target.checked && 'speechSynthesis' in window) speechSynthesis.cancel();
  });

  // Micrófono: dictas y, al callarte, se envía solo.
  const micro = document.getElementById('micro');
  if (micro) {
    const rec = new SR();
    rec.lang = 'es-ES';
    rec.interimResults = true;
    let escuchando = false;
    rec.onresult = e => {
      caja.value = [...e.results].map(r => r[0].transcript).join('');
      ajustarAltura();
    };
    rec.onend = () => {
      escuchando = false;
      micro.setAttribute('aria-pressed', 'false');
      if (estado.textContent === 'Te escucho…') estado.textContent = '';
      if (caja.value.trim()) enviar(caja.value);
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed') toast('Permite el micrófono en el navegador para hablar con Jarvis.');
    };
    micro.addEventListener('click', () => {
      if (escuchando) return rec.stop();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      caja.value = '';
      rec.start();
      escuchando = true;
      micro.setAttribute('aria-pressed', 'true');
      estado.textContent = 'Te escucho…';
    });
  }

  // Viene de «Pídele algo a Jarvis» en Hoy: abre una conversación nueva.
  const pregunta = q.get('q');
  if (pregunta) {
    history.replaceState(null, '', '#/jarvis');
    estadoChats.activo = null;
    enviar(pregunta);
  } else caja.focus();
}
