// Jarvis: asistente con voz que conoce tus datos (dinero, tareas, hábitos, salud y recetas) y actúa.
// El navegador le manda a /api/ia un resumen de tus datos; la IA contesta y propone acciones, que se
// validan aquí (calculos.js → limpiarAccion) y se guardan con tu sesión, como si las hicieras a mano.
// La conversación se queda en este navegador.
import * as store from './store.js';
import { esc, toast, hoy, sumarDias, lunesDe, diaSemana, euros, numero } from './util.js';
import { mesDe, resumenMeses, gastosPorCategoria, tocaHabito, racha, necesidades, limpiarAccion } from './calculos.js';

const $app = document.getElementById('app');
const CLAVE = 'sarten.jarvis';
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

const leerHistorial = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) ?? []; } catch { return []; } };
const guardarHistorial = h => { try { localStorage.setItem(CLAVE, JSON.stringify(h.slice(-50))); } catch { /* sin espacio */ } };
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

async function contexto() {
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
    recetas: recetas.slice(0, 300).map(r => ({ id: r.id, titulo: r.titulo, momento: r.momento, tipo: r.tipo, ultima_vez: ultimaVez.get(r.id) ?? null })),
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

function hablar(texto) {
  if (!vozActiva() || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = 'es-ES';
  u.voice = speechSynthesis.getVoices().find(v => v.lang === 'es-ES') ?? null;
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

/* ---------- vista ---------- */

const SUGERENCIAS = [
  '¿Cómo voy este mes con el dinero?',
  'Organízame el día',
  '¿Qué ceno hoy?',
  'He gastado 23,50 € en el súper',
  'Apunta 8.000 pasos',
  'Crea el hábito de leer 20 minutos por la noche',
];

const burbuja = m => `
  <li class="msg msg--${m.rol}">
    <p>${esc(m.texto).replace(/\n/g, '<br>')}</p>
    ${m.hechos?.length ? `<ul class="msg__hechos">${m.hechos.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  </li>`;

export async function vistaJarvis(q) {
  let historial = leerHistorial();
  $app.innerHTML = `
    <div class="jarvis">
      <header class="jarvis__head wrap wrap--narrow">
        <span class="orbe orbe--grande" id="orbeGrande" aria-hidden="true"><span class="orbe__nucleo"></span></span>
        <div class="jarvis__titulo">
          <h1>Jarvis</h1>
          <p class="jarvis__estado" id="estado" role="status">A tu servicio.</p>
        </div>
        <div class="jarvis__opciones">
          <label class="interruptor"><input type="checkbox" id="voz" ${vozActiva() ? 'checked' : ''}><span>Leer en voz alta</span></label>
          <button type="button" class="btn-texto" id="borrar">Borrar conversación</button>
        </div>
      </header>

      <section class="wrap wrap--narrow">
        <ol class="chat" id="chat" aria-live="polite"></ol>
        <div class="sugerencias" id="sugerencias">${SUGERENCIAS.map(s => `<button type="button" class="etiqueta" data-sugerencia="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      </section>

      <form class="jarvis__form wrap wrap--narrow" id="fJarvis">
        <textarea name="mensaje" rows="1" placeholder="Pídeme lo que quieras…" aria-label="Mensaje para Jarvis" autocomplete="off"></textarea>
        ${SR ? `<button type="button" class="btn btn--secondary btn--icono" id="micro" aria-pressed="false" aria-label="Hablar">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>` : ''}
        <button class="btn btn--primary" type="submit">Enviar</button>
      </form>
    </div>`;

  const chat = document.getElementById('chat');
  const estado = document.getElementById('estado');
  const orbe = document.getElementById('orbeGrande');
  const form = document.getElementById('fJarvis');
  const caja = form.mensaje;
  const pintarChat = () => {
    chat.innerHTML = historial.length ? historial.map(burbuja).join('')
      : '<li class="msg msg--jarvis"><p>Buenas. Sé cómo van tu dinero, tus tareas, tus hábitos, tu salud y tu recetario. Pídeme que apunte algo, que te organice el día o que te diga qué cenar.</p></li>';
    document.getElementById('sugerencias').hidden = historial.length > 0;
    chat.lastElementChild?.scrollIntoView({ block: 'nearest' });
  };
  const ajustarAltura = () => { caja.style.height = 'auto'; caja.style.height = `${Math.min(caja.scrollHeight, 180)}px`; };
  pintarChat();

  let ocupado = false;
  async function enviar(texto) {
    texto = texto.trim();
    if (!texto || ocupado) return;
    ocupado = true;
    historial.push({ rol: 'yo', texto });
    pintarChat();
    caja.value = '';
    ajustarAltura();
    estado.textContent = 'Pensando…';
    orbe.classList.add('orbe--activo');
    try {
      const r = await store.ia({ tarea: 'jarvis', mensaje: texto, historial: historial.slice(-11, -1), contexto: await contexto() });
      const { hechos, ir } = await ejecutar(r.acciones);
      historial.push({ rol: 'jarvis', texto: r.respuesta, hechos });
      guardarHistorial(historial);
      pintarChat();
      hablar(r.respuesta);
      estado.textContent = hechos.length ? 'Hecho.' : 'A tu servicio.';
      if (ir) setTimeout(() => { location.hash = `#${ir}`; }, 1200);
    } catch (err) {
      historial.pop();
      caja.value = texto;
      pintarChat();
      estado.textContent = err.message;
    } finally {
      ocupado = false;
      orbe.classList.remove('orbe--activo');
    }
  }

  form.addEventListener('submit', e => { e.preventDefault(); enviar(caja.value); });
  caja.addEventListener('input', ajustarAltura);
  // Intro envía; Mayúsculas + Intro hace un salto de línea.
  caja.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(caja.value); }
  });
  document.getElementById('sugerencias').addEventListener('click', e => {
    const s = e.target.closest('[data-sugerencia]')?.dataset.sugerencia;
    if (s) enviar(s);
  });
  document.getElementById('voz').addEventListener('change', e => {
    try { localStorage.setItem(`${CLAVE}.voz`, e.target.checked ? '1' : '0'); } catch { /* sin almacenamiento */ }
    if (!e.target.checked && 'speechSynthesis' in window) speechSynthesis.cancel();
  });
  document.getElementById('borrar').addEventListener('click', () => {
    if (!historial.length || !confirm('¿Borrar la conversación?')) return;
    historial = [];
    guardarHistorial(historial);
    pintarChat();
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
      orbe.classList.remove('orbe--escucha');
      if (estado.textContent === 'Te escucho…') estado.textContent = 'A tu servicio.';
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
      orbe.classList.add('orbe--escucha');
      estado.textContent = 'Te escucho…';
    });
  }

  // Viene de «Pídele algo a Jarvis» en Hoy.
  const pregunta = q.get('q');
  if (pregunta) {
    history.replaceState(null, '', '#/jarvis');
    enviar(pregunta);
  } else caja.focus();
}
