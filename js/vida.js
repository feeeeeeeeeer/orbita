// Panel de vida: Hoy (#/), Dinero (#/dinero), Día: tareas y hábitos (#/dia) y Salud (#/salud).
// Mismo estilo que el recetario: cada vista pinta todo en #app y, tras guardar, se vuelve a pintar.
import * as store from './store.js';
import { MOMENTOS } from './store.js';
import {
  esc, cap, toast, momentoAhora, aFecha, hoy, sumarDias, fechaCorta, diaSemana, fechaValida, nombreMes, euros, numero,
} from './util.js';
import {
  mesDe, sumarMeses, diaSemanaIdx, resumenMeses, gastosPorCategoria, tocaHabito, racha, cumplimiento, necesidades, OBJETIVOS,
  recurrentesPendientes, ultimoAlCrear, gastosHormiga, subidas, proximoMes,
  deCuenta, saldo, marcarRepetidos, categoriasRecordadas, clave, TRANSFERENCIA, esTransferencia, otraMitad, ritmoHucha, serieDePeso,
} from './calculos.js';

const $app = document.getElementById('app');

// Pinta la vista y devuelve su raíz: los eventos van en la raíz, que se descarta al volver a pintar.
function pintar(html) {
  $app.innerHTML = `<div class="vida">${html}</div>`;
  return $app.firstElementChild;
}

// Manejador que muestra el error en un aviso en vez de perderlo en la consola.
const seguro = fn => async e => {
  try { await fn(e); } catch (err) { console.error(err); toast(`No se ha podido guardar: ${err.message}`); }
};

// Apunta los gastos e ingresos fijos que han tocado desde la última vez y devuelve la lista de fijos.
// Sin red, o sin la tabla creada aún (supabase/schema.sql), no molesta: lo intenta la próxima vez.
async function aplicarFijos() {
  try {
    const fijos = await store.filas('recurrentes');
    for (const { recurrente: r, mes, fecha } of recurrentesPendientes(fijos, hoy())) {
      // ponytail: dos dispositivos abriendo Dinero a la vez podrían apuntarlo dos veces; bloquear en la base de datos si pasa.
      await store.guardarFila('movimientos', { tipo: r.tipo, importe: +r.importe, fecha, categoria: r.categoria, concepto: r.concepto, ...(r.cuenta_id && { cuenta_id: r.cuenta_id }) });
      r.ultimo = mes;
      await store.guardarFila('recurrentes', { ...r });
    }
    return fijos;
  } catch (err) {
    console.warn('Fijos sin aplicar:', err.message);
    return [];
  }
}

const sum = (xs, k) => xs.reduce((s, x) => s + (Number(x[k]) || 0), 0);
const plural = (n, uno, varios) => `${numero(n)} ${n === 1 ? uno : varios}`;

const navFecha = (ruta, d) => `
  <div class="semana__nav">
    <a class="btn btn--secondary btn--icono" href="#/${ruta}?d=${sumarDias(d, -1)}" aria-label="Día anterior">‹</a>
    <span class="semana__rango">${d === hoy() ? 'Hoy' : cap(diaSemana(d))}, ${fechaCorta(d)}</span>
    <a class="btn btn--secondary btn--icono" href="#/${ruta}?d=${sumarDias(d, 1)}" aria-label="Día siguiente">›</a>
    ${d !== hoy() ? `<a class="link-more" href="#/${ruta}">Hoy</a>` : ''}
  </div>`;

/* ---------- gráficos (HTML y CSS: el texto se lee a su tamaño en cualquier pantalla) ---------- */

// Redondea hacia arriba a un número limpio (y con mitad limpia) para el tope del eje.
function techo(v) {
  if (v <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(x => x >= v);
}

// series: [{ nombre, clase, valores }]. porSigno: color verde/rojo según el signo (ahorro neto).
// meta: { valor, nombre } línea de objetivo. fmt: formatea un valor para ejes y avisos.
function grafico({ titulo, etiquetas, series, fmt, porSigno = false, meta = null, detalle = etiquetas }) {
  const todos = series.flatMap(s => s.valores).concat(meta ? [meta.valor] : []);
  const arriba = techo(Math.max(0, ...todos)), abajo = techo(Math.max(0, ...todos.map(v => -v)));
  const rango = arriba + abajo || 1;
  const pct = v => (Math.abs(v) / rango) * 100;
  const cero = (abajo / rango) * 100;
  const guias = [...new Set([arriba, arriba / 2, 0, -abajo / 2, -abajo])];

  return `
  <figure class="graf">
    <figcaption class="graf__head">
      <h3>${titulo}</h3>
      ${series.length > 1 ? `<ul class="leyenda">${series.map(s => `<li><i class="muestra ${s.clase}"></i>${s.nombre}</li>`).join('')}</ul>` : ''}
    </figcaption>
    <div class="graf__plot">
      ${guias.map(v => `<div class="graf__guia ${v === 0 ? 'graf__guia--cero' : ''}" style="bottom:${cero + (v >= 0 ? pct(v) : -pct(v))}%"><span>${fmt(v)}</span></div>`).join('')}
      ${meta ? `<div class="graf__meta" style="bottom:${cero + pct(meta.valor)}%"><span>${meta.nombre}</span></div>` : ''}
      <div class="graf__cols">${etiquetas.map((et, i) => `
        <div class="graf__col">${series.map(s => {
          const v = s.valores[i];
          const clase = porSigno ? (v < 0 ? 'c-neg' : 'c-pos') : s.clase;
          const pos = v >= 0 ? `bottom:${cero}%` : `bottom:${cero - pct(v)}%`;
          const txt = esc(`${s.nombre}, ${detalle[i]}: ${fmt(v)}`);
          return `<div class="graf__hueco"><span class="barra ${clase} ${v < 0 ? 'barra--neg' : ''}" style="${pos};height:${pct(v)}%"
            tabindex="0" role="img" aria-label="${txt}" data-tip="${txt}"></span></div>`;
        }).join('')}</div>`).join('')}
      </div>
    </div>
    <div class="graf__x" aria-hidden="true">${etiquetas.map(e => `<span>${esc(e)}</span>`).join('')}</div>
    <details class="graf__tabla">
      <summary>Ver como tabla</summary>
      <table>
        <thead><tr><th scope="col"></th>${series.map(s => `<th scope="col">${s.nombre}</th>`).join('')}</tr></thead>
        <tbody>${detalle.map((et, i) => `<tr><th scope="row">${esc(et)}</th>${series.map(s => `<td>${fmt(s.valores[i])}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </details>
  </figure>`;
}

// Barras horizontales para un reparto (gastos por categoría): una sola serie, valor escrito al lado.
const reparto = (filas, fmt) => {
  const max = Math.max(...filas.map(f => f.valor), 1);
  return `<ul class="reparto">${filas.map(f => `
    <li><span class="reparto__nombre">${esc(cap(f.nombre))}</span>
      <span class="reparto__pista"><span class="reparto__barra" style="width:${(f.valor / max) * 100}%"></span></span>
      <span class="reparto__valor">${fmt(f.valor)}</span></li>`).join('')}</ul>`;
};

const progreso = (valor, objetivo, clase = '') => `
  <span class="progreso ${clase}" role="progressbar" aria-valuemin="0" aria-valuemax="${objetivo}" aria-valuenow="${Math.round(valor)}">
    <span style="width:${Math.min(100, objetivo ? (valor / objetivo) * 100 : 0)}%"></span></span>`;

// Línea para lo que cambia poco a poco (el peso): eje desde el mínimo, no desde 0, y fechas a escala.
function linea({ titulo, puntos, fmt }) {
  const vs = puntos.map(p => p.valor);
  const min = Math.min(...vs), max = Math.max(...vs), alto = max - min || 1;
  const t0 = aFecha(puntos[0].fecha).getTime(), ancho = aFecha(puntos.at(-1).fecha).getTime() - t0 || 1;
  const xy = puntos.map(p => `${(((aFecha(p.fecha).getTime() - t0) / ancho) * 100).toFixed(2)},${(38 - ((p.valor - min) / alto) * 36).toFixed(2)}`).join(' ');
  const dif = vs.at(-1) - vs[0];
  return `
  <figure class="graf linea">
    <figcaption class="graf__head"><h3>${titulo}</h3>
      <span class="bloque__dato">${dif === 0 ? 'Igual' : `${dif > 0 ? '+' : '−'}${fmt(Math.abs(dif))}`} desde el ${fechaCorta(puntos[0].fecha)}</span></figcaption>
    <div class="linea__plot">
      <span class="linea__y">${fmt(max)}</span><span class="linea__y linea__y--abajo">${fmt(min)}</span>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="${esc(`${titulo}: de ${fmt(vs[0])} a ${fmt(vs.at(-1))}`)}">
        <polyline points="${xy}"></polyline></svg>
    </div>
    <div class="graf__x" aria-hidden="true"><span>${fechaCorta(puntos[0].fecha)}</span><span>${fechaCorta(puntos.at(-1).fecha)}</span></div>
    <details class="graf__tabla">
      <summary>Ver como tabla</summary>
      <table><tbody>${puntos.map(p => `<tr><th scope="row">${fechaCorta(p.fecha)}</th><td>${fmt(p.valor)}</td></tr>`).join('')}</tbody></table>
    </details>
  </figure>`;
}

/* ---------- tareas y hábitos (compartido por Hoy y Día) ---------- */

const ordenTareas = (a, b) => Number(a.hecha) - Number(b.hecha) || (a.hora || '99').localeCompare(b.hora || '99') || a.creado.localeCompare(b.creado);

const filaTarea = (t, { mover } = {}) => `
  <li class="tarea ${t.hecha ? 'tarea--hecha' : ''}">
    <label><input type="checkbox" data-tarea="${esc(t.id)}" ${t.hecha ? 'checked' : ''}>
      ${t.hora ? `<span class="tarea__hora">${esc(t.hora)}</span>` : ''}<span class="tarea__titulo">${esc(t.titulo)}</span></label>
    ${mover ? `<button type="button" class="btn-texto" data-mover="${esc(t.id)}">${mover}</button>` : ''}
    <button type="button" class="icono-btn estrella" data-estrella="${esc(t.id)}" aria-pressed="${t.importante}" aria-label="Importante">★</button>
    <button type="button" class="icono-btn" data-borrar-tarea="${esc(t.id)}" aria-label="Borrar ${esc(t.titulo)}">×</button>
  </li>`;

const formTarea = (fecha, conHora = true) => `
  <form class="alta" data-alta-tarea="${fecha ?? ''}">
    <input name="titulo" required placeholder="${fecha ? 'Nueva tarea' : 'Apunta algo para más adelante'}" aria-label="Nueva tarea" autocomplete="off">
    ${conHora ? '<input name="hora" type="time" aria-label="Hora (opcional)">' : ''}
    <button class="btn btn--primary" type="submit">Añadir</button>
  </form>`;

const chipHabito = (h, fecha) => {
  const hecho = (h.hechos ?? []).includes(fecha);
  const r = racha(h, hoy());
  return `
  <button type="button" class="habito-chip" data-habito="${esc(h.id)}" aria-pressed="${hecho}">
    <span class="habito-chip__check" aria-hidden="true"></span>
    <span>${esc(h.nombre)}</span>${r > 1 ? `<small>${r} días</small>` : ''}
  </button>`;
};

// Eventos de tareas y hábitos dentro de `raiz`. Tras cada cambio se vuelve a pintar con `repintar`.
function enlazarDia(raiz, { tareas, habitos, fecha, repintar }) {
  const tarea = id => tareas.find(t => t.id === id);
  raiz.addEventListener('change', seguro(async e => {
    const id = e.target.dataset.tarea;
    if (!id) return;
    await store.guardarFila('tareas', { ...tarea(id), hecha: e.target.checked });
    tarea(id).hecha = e.target.checked;
    e.target.closest('li').classList.toggle('tarea--hecha', e.target.checked);
  }));
  raiz.addEventListener('click', seguro(async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.estrella) {
      const t = tarea(d.estrella);
      await store.guardarFila('tareas', { ...t, importante: !t.importante });
      return repintar();
    }
    if (d.borrarTarea) { await store.borrarFila('tareas', d.borrarTarea); return repintar(); }
    if (d.mover) { await store.guardarFila('tareas', { ...tarea(d.mover), fecha }); return repintar(); }
    if (d.habito) {
      const h = habitos.find(x => x.id === d.habito);
      const hechos = (h.hechos ?? []).includes(fecha) ? h.hechos.filter(x => x !== fecha) : [...(h.hechos ?? []), fecha].sort();
      await store.guardarFila('habitos', { ...h, hechos });
      return repintar();
    }
  }));
  raiz.addEventListener('submit', seguro(async e => {
    const f = e.target;
    if (!('altaTarea' in f.dataset)) return;
    e.preventDefault();
    const { titulo, hora = '' } = Object.fromEntries(new FormData(f));
    if (!titulo.trim()) return;
    await store.guardarFila('tareas', { titulo: titulo.trim(), hora, fecha: f.dataset.altaTarea || null });
    await repintar();
    // Para apuntar varias seguidas: el cursor vuelve al mismo cuadro.
    $app.querySelector(`[data-alta-tarea="${f.dataset.altaTarea}"] input`)?.focus();
  }));
}

/* ---------- Hoy ---------- */

const SALUDO = h => (h >= 6 && h < 14 ? 'Buenos días' : h >= 14 && h < 21 ? 'Buenas tardes' : 'Buenas noches');
const ANIMOS = ['Fatal', 'Regular', 'Normal', 'Bien', 'Genial'];

export async function vistaHoy() {
  const h = hoy();
  await aplicarFijos();
  const [perfil, tareas, habitos, dias, movs, ingestas, entrenos, plan, recetas] = await Promise.all([
    store.getPerfil(), store.filas('tareas'), store.filas('habitos'), store.filas('dias', 'fecha'), store.filas('movimientos', 'fecha'),
    store.filas('ingestas'), store.filas('entrenos'), store.comidas(h, h), store.list(),
  ]);
  const dia = dias.find(d => d.fecha === h) ?? {};
  const deHoy = tareas.filter(t => t.fecha === h || (t.fecha && t.fecha < h && !t.hecha)).sort(ordenTareas);
  const tres = deHoy.filter(t => t.importante).slice(0, 3);
  const habHoy = habitos.filter(x => tocaHabito(x, h));
  const habHechos = habHoy.filter(x => x.hechos?.includes(h)).length;
  const mes = mesDe(h);
  const [r] = resumenMeses(movs, mes, 1);
  const n = necesidades(perfil);
  const kcal = sum(ingestas.filter(i => i.fecha === h), 'kcal');
  const objPasos = perfil.objetivo_pasos ?? 10000;
  const porId = new Map(recetas.map(x => [x.id, x]));
  const pendientes = deHoy.filter(t => !t.hecha).length;

  const frase = [
    pendientes ? `Te ${pendientes === 1 ? 'queda 1 tarea' : `quedan ${pendientes} tareas`}` : deHoy.length ? 'Tareas al día' : 'Sin tareas para hoy',
    habHoy.length ? `${habHechos} de ${habHoy.length} hábitos hechos` : '',
    dia.pasos ? plural(dia.pasos, 'paso', 'pasos') : '',
  ].filter(Boolean).join(', ');

  const raiz = pintar(`
    <section class="hoy-hero wrap">
      <p class="hoy-hero__fecha">${cap(diaSemana(h))}, ${fechaCorta(h)}</p>
      <h1>${SALUDO(new Date().getHours())}${perfil.nombre ? `, ${esc(perfil.nombre)}` : ''}.</h1>
      <p class="hoy-hero__resumen">${frase}.</p>
      <form class="pregunta" id="fPregunta">
        <input name="q" placeholder="Pídele algo a Jarvis…" aria-label="Pregunta a Jarvis" autocomplete="off">
        <button class="btn btn--primary" type="submit">Preguntar</button>
      </form>
    </section>

    <section class="panel wrap">
      <article class="bloque bloque--tres">
        <header class="bloque__head"><h2>Las 3 de hoy</h2><a class="link-more" href="#/dia">Planificar</a></header>
        ${tres.length ? `<ol class="tres">${tres.map(t => `
          <li class="${t.hecha ? 'tarea--hecha' : ''}"><label><input type="checkbox" data-tarea="${esc(t.id)}" ${t.hecha ? 'checked' : ''}>
            <span class="tarea__titulo">${esc(t.titulo)}</span></label></li>`).join('')}</ol>`
          : '<p class="bloque__vacio">Marca con ★ las tres tareas que harían de hoy un buen día.</p>'}
      </article>

      <article class="bloque">
        <header class="bloque__head"><h2>Agenda</h2><span class="bloque__dato">${deHoy.filter(t => t.hecha).length}/${deHoy.length}</span></header>
        ${deHoy.length ? `<ul class="tareas">${deHoy.map(t => filaTarea(t, { mover: t.fecha < h ? 'A hoy' : '' })).join('')}</ul>` : ''}
        ${formTarea(h)}
      </article>

      <article class="bloque">
        <header class="bloque__head"><h2>Hábitos</h2><span class="bloque__dato">${habHechos}/${habHoy.length}</span></header>
        ${habHoy.length ? `<div class="habitos-hoy">${habHoy.map(x => chipHabito(x, h)).join('')}</div>`
          : '<p class="bloque__vacio">Aún no tienes hábitos para hoy. <a href="#/dia">Crea el primero</a>.</p>'}
      </article>

      <a class="bloque bloque--enlace" href="#/dinero">
        <header class="bloque__head"><h2>Dinero en ${nombreMes(mes).split(' ')[0]}</h2></header>
        <p class="cifra ${r.neto < 0 ? 'cifra--neg' : ''}">${euros(r.neto, false)}</p>
        <p class="bloque__sub">de ahorro neto: ${euros(r.ingresos, false)} de ingresos y ${euros(r.gastos, false)} de gastos</p>
        ${perfil.presupuesto ? `${progreso(r.gastos, perfil.presupuesto, r.gastos > perfil.presupuesto ? 'progreso--neg' : '')}
          <p class="bloque__sub">${euros(Math.max(0, perfil.presupuesto - r.gastos), false)} de presupuesto disponibles</p>` : ''}
      </a>

      <article class="bloque">
        <header class="bloque__head"><h2>Salud</h2><a class="link-more" href="#/salud">Ver</a></header>
        <form class="alta" id="fPasos">
          <input id="pasosHoy" name="pasos" type="number" min="0" inputmode="numeric" value="${dia.pasos ?? ''}" placeholder="Pasos de hoy" aria-label="Pasos de hoy">
          <button class="btn btn--secondary" type="submit">Guardar</button>
        </form>
        ${progreso(dia.pasos ?? 0, objPasos)}
        <p class="bloque__sub">${numero(dia.pasos ?? 0)} de ${numero(objPasos)} pasos</p>
        <dl class="mini-datos">
          <div><dt>Calorías</dt><dd>${numero(kcal)}${n ? ` / ${numero(n.kcal)}` : ''}</dd></div>
          <div><dt>Entreno</dt><dd>${plural(entrenos.filter(e => e.fecha === h).length, 'ejercicio', 'ejercicios')}</dd></div>
        </dl>
      </article>

      <article class="bloque">
        <header class="bloque__head"><h2>En la mesa</h2><a class="link-more" href="#/semana">Semana</a></header>
        ${plan.some(c => porId.has(c.receta_id)) ? `<ul class="mesa">${MOMENTOS.flatMap(m => plan.filter(c => c.momento === m && porId.has(c.receta_id)).map(c => `
          <li><span>${cap(m)}</span><a href="#/receta/${esc(c.receta_id)}">${esc(porId.get(c.receta_id).titulo)}</a></li>`)).join('')}</ul>`
          : '<p class="bloque__vacio">Nada planificado para hoy. <a href="#/semana">Rellena la semana</a>.</p>'}
      </article>

      <article class="bloque bloque--ancho">
        <header class="bloque__head"><h2>¿Cómo estás?</h2></header>
        <div class="animo" role="group" aria-label="Ánimo de hoy">${ANIMOS.map((a, i) => `
          <button type="button" class="etiqueta" data-animo="${i + 1}" aria-pressed="${dia.animo === i + 1}">${a}</button>`).join('')}
        </div>
        <div class="field-row">
          <label class="field"><span>Horas de sueño</span>
            <input id="sueno" type="number" min="0" max="24" step="0.5" inputmode="decimal" value="${dia.sueno ?? ''}"></label>
          <label class="field"><span>Peso <small>kg, opcional</small></span>
            <input id="peso" type="number" min="30" max="300" step="0.1" inputmode="decimal" value="${dia.peso ?? ''}"></label>
        </div>
        <label class="field"><span>Diario <small>se guarda al salir del cuadro</small></span>
          <textarea id="diario" rows="3" placeholder="Qué ha pasado hoy, qué agradeces, qué mejorarías…">${esc(dia.nota ?? '')}</textarea></label>
      </article>
    </section>`);

  enlazarDia(raiz, { tareas, habitos, fecha: h, repintar: vistaHoy });
  raiz.querySelector('#fPregunta').addEventListener('submit', e => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    location.hash = q ? `#/jarvis?q=${encodeURIComponent(q)}` : '#/jarvis';
  });
  raiz.querySelector('#fPasos').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    await store.guardarDia(h, { pasos: Math.max(0, Math.round(+e.target.pasos.value || 0)) });
    toast('Pasos guardados');
    vistaHoy();
  }));
  raiz.querySelectorAll('[data-animo]').forEach(b => b.addEventListener('click', seguro(async () => {
    await store.guardarDia(h, { animo: +b.dataset.animo });
    raiz.querySelectorAll('[data-animo]').forEach(x => x.setAttribute('aria-pressed', x === b));
  })));
  const guardarCampo = (sel, campo, conv) => raiz.querySelector(sel).addEventListener('change', seguro(async e => {
    await store.guardarDia(h, { [campo]: conv(e.target.value) });
    toast('Guardado');
  }));
  guardarCampo('#sueno', 'sueno', v => (v === '' ? null : +v));
  guardarCampo('#peso', 'peso', v => (v === '' ? null : +v));
  guardarCampo('#diario', 'nota', v => v.trim());
}

/* ---------- Dinero ---------- */

const CATEGORIAS = {
  gasto: ['súper', 'restaurantes', 'casa', 'transporte', 'ocio', 'salud', 'ropa', 'suscripciones', 'viajes', 'regalos', 'otros', TRANSFERENCIA],
  ingreso: ['nómina', 'extra', 'ventas', 'regalos', 'otros', TRANSFERENCIA],
};
const mesCorto = mes => aFecha(`${mes}-01`).toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');

export async function vistaDinero(q) {
  const h = hoy();
  const mes = /^\d{4}-\d{2}$/.test(q.get('m') ?? '') ? q.get('m') : mesDe(h);
  const todosFijos = await aplicarFijos();
  const [todos, perfil, cuentas] = await Promise.all([
    store.filas('movimientos', 'fecha'), store.getPerfil(),
    store.filas('cuentas').catch(() => []), // sin la tabla aún (supabase/schema.sql): sin cuentas
  ]);
  const huchas = await store.filas('huchas').catch(() => []);
  const apartado = sum(huchas, 'apartado');
  // Ventanas: «Todas» (cuenta = null) o una cuenta. Todo lo de abajo se calcula solo con lo de esa ventana.
  const cuenta = cuentas.find(c => c.id === q.get('c')) ?? null;
  const movs = deCuenta(todos, cuenta?.id, cuentas);
  const fijos = deCuenta(todosFijos, cuenta?.id, cuentas);
  const ruta = (m, c = cuenta?.id) => `#/dinero?m=${m}${c ? `&c=${c}` : ''}`;
  const saldos = new Map(cuentas.map(c => [c.id, saldo(c, todos, cuentas)]));
  const saldoVista = cuenta ? saldos.get(cuenta.id) : [...saldos.values()].reduce((a, b) => a + b, 0);
  // Selector de cuenta para los formularios (la de la ventana, o la primera).
  const elegirCuenta = () => (cuentas.length ? `<label class="field"><span>Cuenta</span><select name="cuenta_id">${cuentas.map(c => `
    <option value="${esc(c.id)}" ${c.id === (cuenta ?? cuentas[0]).id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>` : '');
  const meses = resumenMeses(movs, mes, 6);
  const r = meses.at(-1);
  const tasa = r.ingresos ? Math.round((r.neto / r.ingresos) * 100) : null;
  const cats = gastosPorCategoria(movs, mes);
  const delMes = movs.filter(m => mesDe(m.fecha) === mes).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));
  const usadas = [...new Set([...todos.map(m => m.categoria), ...CATEGORIAS.gasto, ...CATEGORIAS.ingreso])];
  const fmt = v => euros(v, false);
  const etiquetas = meses.map(m => mesCorto(m.mes));
  const detalle = meses.map(m => nombreMes(m.mes));
  const nombre = nombreMes(mes).split(' ')[0];
  const hormiga = gastosHormiga(movs, mes);
  const suben = subidas(movs, mes);
  const prox = mes === mesDe(h) && fijos.length ? proximoMes(fijos, h) : null;
  // ¿Y si lo recortas?: fijos de gasto y gastos hormiga, con lo que ahorrarías en un año.
  const recortables = [
    ...fijos.filter(f => f.tipo === 'gasto').map(f => ({ nombre: f.concepto || cap(f.categoria), detalle: `${euros(f.importe)} al mes`, anual: +f.importe * 12 })),
    ...hormiga.map(x => ({ nombre: x.concepto, detalle: `${plural(x.veces, 'vez', 'veces')} este mes`, anual: x.anual })),
  ];

  const raiz = pintar(`
    <section class="page-head wrap">
      <h1>Dinero</h1>
      <div class="semana__nav">
        <a class="btn btn--secondary btn--icono" href="${ruta(sumarMeses(mes, -1))}" aria-label="Mes anterior">‹</a>
        <span class="semana__rango">${cap(nombreMes(mes))}</span>
        <a class="btn btn--secondary btn--icono" href="${ruta(sumarMeses(mes, 1))}" aria-label="Mes siguiente">›</a>
        ${mes !== mesDe(h) ? `<a class="link-more" href="${ruta(mesDe(h))}">Este mes</a>` : ''}
      </div>
    </section>

    ${cuentas.length ? `<nav class="ventanas wrap" aria-label="Cuentas">
      <a href="${ruta(mes, null)}" ${cuenta ? '' : 'aria-current="page"'}>Todas</a>
      ${cuentas.map(c => `<a href="${ruta(mes, c.id)}" ${c.id === cuenta?.id ? 'aria-current="page"' : ''}>${esc(c.nombre)}</a>`).join('')}
    </nav>` : ''}

    <section class="cifras wrap">
      ${cuentas.length ? `<div class="cifra-tile"><span>${cuenta ? 'Saldo' : 'Saldo total'}</span><strong class="${saldoVista < 0 ? 'cifra--neg' : ''}">${euros(saldoVista)}</strong>
        ${!cuenta && apartado ? `<small>${euros(saldoVista - apartado)} libres sin las huchas</small>` : ''}</div>` : ''}
      <div class="cifra-tile"><span>Ingresos</span><strong>${euros(r.ingresos)}</strong></div>
      <div class="cifra-tile"><span>Gastos</span><strong>${euros(r.gastos)}</strong></div>
      <div class="cifra-tile"><span>Ahorro neto</span><strong class="${r.neto < 0 ? 'cifra--neg' : 'cifra--pos'}">${euros(r.neto)}</strong></div>
      <div class="cifra-tile"><span>Tasa de ahorro</span><strong>${tasa == null ? 'Sin datos' : `${tasa} %`}</strong></div>
    </section>

    ${prox || hormiga.length || suben.length ? `<section class="wrap salud-grid">
      ${prox ? `<div class="bloque">
        <h2>Tu próximo mes</h2>
        <ul class="fijos">${prox.cobros.map(c => `
          <li class="mov">
            <span class="mov__fecha">${aFecha(c.fecha).getDate()}</span>
            <span class="mov__texto"><strong>${esc(c.concepto || cap(c.categoria))}</strong><small>${cap(fechaCorta(c.fecha))}</small></span>
            <span class="mov__importe ${c.tipo === 'ingreso' ? 'cifra--pos' : ''}">${c.tipo === 'ingreso' ? '+' : '−'}${euros(c.importe)}</span>
          </li>`).join('')}</ul>
        <p class="bloque__sub">Entran ${euros(prox.entra)} y salen ${euros(prox.sale)} en fijos: te quedan
          <strong class="${prox.libre < 0 ? 'cifra--neg' : 'cifra--pos'}">${euros(prox.libre)}</strong> libres.</p>
      </div>` : ''}
      ${hormiga.length ? `<div class="bloque">
        <h2>Gastos hormiga</h2>
        <p class="bloque__sub">Pagos de 10 € o menos que se repiten en ${nombre}.</p>
        <ul class="fijos">${hormiga.map(x => `
          <li class="mov">
            <span class="mov__fecha">${x.veces}×</span>
            <span class="mov__texto"><strong>${esc(x.concepto)}</strong><small>≈ ${euros(x.anual, false)} al año a este ritmo</small></span>
            <span class="mov__importe">−${euros(x.total)}</span>
          </li>`).join('')}</ul>
        <p class="bloque__sub">En total ${euros(sum(hormiga, 'total'))} este mes, unos ${euros(sum(hormiga, 'anual'), false)} al año.</p>
      </div>` : ''}
      ${suben.length ? `<div class="bloque">
        <h2>Han subido</h2>
        <ul class="fijos">${suben.map(x => `
          <li class="mov">
            <span class="mov__texto"><strong>${esc(x.concepto)}</strong><small>Antes ${euros(x.antes)}, ahora ${euros(x.ahora)}</small></span>
            <span class="mov__importe cifra--neg">+${euros(x.subida)}</span>
          </li>`).join('')}</ul>
      </div>` : ''}
    </section>` : ''}

    ${recortables.length ? `<section class="wrap salud-grid"><form class="bloque" id="fRecorte">
      <h2>¿Y si lo recortas?</h2>
      <p class="bloque__sub">Marca lo que podrías quitar.</p>
      <ul class="fijos">${recortables.map((x, i) => `
        <li><label class="mov recorte">
          <input type="checkbox" name="r" value="${i}">
          <span class="mov__texto"><strong>${esc(x.nombre)}</strong><small>${esc(x.detalle)}</small></span>
          <span class="mov__importe">${euros(x.anual, false)}/año</span>
        </label></li>`).join('')}</ul>
      <p class="bloque__sub" id="ahorroRecorte" aria-live="polite">Marca algo para ver cuánto ahorrarías.</p>
    </form></section>` : ''}

    <section class="wrap salud-grid">
      <form class="bloque" id="fMov">
        <h2>Apuntar</h2>
        <div class="segmented" role="radiogroup" aria-label="Tipo">
          <label><input type="radio" name="tipo" value="gasto" checked><span>Gasto</span></label>
          <label><input type="radio" name="tipo" value="ingreso"><span>Ingreso</span></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Importe (€)</span><input name="importe" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0,00"></label>
          <label class="field"><span>Fecha</span><input name="fecha" type="date" required value="${mes === mesDe(h) ? h : `${mes}-01`}"></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Categoría</span><input name="categoria" list="categorias" required placeholder="súper" autocapitalize="none"></label>
          <label class="field"><span>Concepto <small>opcional</small></span><input name="concepto" placeholder="Mercadona"></label>
        </div>
        ${elegirCuenta()}
        <datalist id="categorias">${usadas.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
        <button class="btn btn--primary" type="submit">Guardar</button>
      </form>

      <form class="bloque" id="fPresupuesto">
        <h2>Presupuesto</h2>
        <p class="bloque__sub">Lo máximo que quieres gastar al mes.</p>
        ${perfil.presupuesto ? `${progreso(r.gastos, perfil.presupuesto, r.gastos > perfil.presupuesto ? 'progreso--neg' : '')}
          <p class="bloque__sub">${r.gastos > perfil.presupuesto ? `Te has pasado ${euros(r.gastos - perfil.presupuesto)}.` : `Quedan ${euros(perfil.presupuesto - r.gastos)}.`}</p>` : ''}
        <div class="alta">
          <input name="presupuesto" type="number" min="1" step="1" inputmode="numeric" value="${perfil.presupuesto ?? ''}" placeholder="1200" aria-label="Presupuesto mensual en euros">
          <button class="btn btn--secondary" type="submit">Guardar</button>
        </div>
      </form>

      <form class="bloque" id="fFijo">
        <h2>Fijos del mes</h2>
        <p class="bloque__sub">Alquiler, nómina, suscripciones… Se apuntan solos el día que toca.</p>
        ${fijos.length ? `<ul class="fijos">${fijos.map(f => `
          <li class="mov">
            <span class="mov__fecha">${f.dia}</span>
            <span class="mov__texto"><strong>${esc(f.concepto || cap(f.categoria))}</strong><small>${esc(cap(f.categoria))}, el día ${f.dia}</small></span>
            <span class="mov__importe ${f.tipo === 'ingreso' ? 'cifra--pos' : ''}">${f.tipo === 'ingreso' ? '+' : '−'}${euros(f.importe)}</span>
            <button type="button" class="icono-btn" data-borrar-fijo="${esc(f.id)}" aria-label="Quitar ${esc(f.concepto || f.categoria)}">×</button>
          </li>`).join('')}</ul>` : ''}
        <div class="segmented" role="radiogroup" aria-label="Tipo de fijo">
          <label><input type="radio" name="tipo" value="gasto" checked><span>Gasto</span></label>
          <label><input type="radio" name="tipo" value="ingreso"><span>Ingreso</span></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Concepto</span><input name="concepto" required placeholder="Alquiler" autocomplete="off"></label>
          <label class="field"><span>Importe (€)</span><input name="importe" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0,00"></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Categoría</span><input name="categoria" list="categorias" required placeholder="casa" autocapitalize="none" autocomplete="off"></label>
          <label class="field"><span>Día del mes</span><input name="dia" type="number" min="1" max="31" inputmode="numeric" required placeholder="1"></label>
        </div>
        ${elegirCuenta()}
        <button class="btn btn--secondary" type="submit">Añadir fijo</button>
      </form>

      <form class="bloque" id="fExtracto">
        <h2>Importar extracto</h2>
        <p class="bloque__sub">El CSV, Excel o PDF que te bajas del banco. La IA saca los movimientos y les pone categoría;
          lo que ya estaba apuntado no se repite y las categorías que corrijas se recuerdan.</p>
        ${elegirCuenta()}
        <input name="archivo" type="file" required accept=".csv,.txt,.xlsx,.xls,.pdf,text/csv,application/pdf" aria-label="Extracto del banco">
        <button class="btn btn--secondary" type="submit">Leer extracto</button>
        <div id="revision"></div>
      </form>

      <form class="bloque" id="fCuenta">
        <h2>Cuentas</h2>
        <p class="bloque__sub">Una por cada banco o tarjeta, con lo que tienes hoy. A partir de ahí el saldo se calcula solo.</p>
        ${cuentas.length ? `<ul class="fijos">${cuentas.map((c, i) => `
          <li class="mov">
            <span class="mov__texto"><strong>${esc(c.nombre)}</strong><small>${i === 0 ? 'Principal: aquí va lo apuntado sin cuenta. ' : ''}Desde el ${fechaCorta(c.desde)}</small></span>
            <span class="mov__importe ${saldos.get(c.id) < 0 ? 'cifra--neg' : ''}">${euros(saldos.get(c.id))}</span>
            <button type="button" class="icono-btn" data-borrar-cuenta="${esc(c.id)}" aria-label="Quitar ${esc(c.nombre)}">×</button>
          </li>`).join('')}</ul>` : ''}
        <div class="field-row">
          <label class="field"><span>${cuenta ? `Saldo de ${esc(cuenta.nombre)} hoy` : 'Nombre'}</span>${cuenta
            ? `<input name="saldo" type="number" step="0.01" inputmode="decimal" required value="${saldos.get(cuenta.id)}">`
            : '<input name="nombre" required placeholder="BBVA" autocomplete="off">'}</label>
          ${cuenta ? '' : '<label class="field"><span>Saldo hoy (€)</span><input name="saldo" type="number" step="0.01" inputmode="decimal" required placeholder="0,00"></label>'}
        </div>
        <button class="btn btn--secondary" type="submit">${cuenta ? 'Ajustar saldo' : 'Añadir cuenta'}</button>
      </form>

      ${cuentas.length > 1 ? `<form class="bloque" id="fTransferencia">
        <h2>Pasar dinero entre cuentas</h2>
        <p class="bloque__sub">Cambia el saldo de las dos cuentas, pero no cuenta como gasto ni como ingreso.</p>
        <div class="field-row">
          <label class="field"><span>De</span><select name="de">${cuentas.map(c => `<option value="${esc(c.id)}" ${c.id === cuenta?.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>
          <label class="field"><span>A</span><select name="a">${cuentas.map((c, i) => `<option value="${esc(c.id)}" ${i === (cuentas[0].id === (cuenta?.id ?? cuentas[0].id) ? 1 : 0) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Importe (€)</span><input name="importe" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0,00"></label>
          <label class="field"><span>Fecha</span><input name="fecha" type="date" required value="${h}"></label>
        </div>
        <button class="btn btn--secondary" type="submit">Pasar</button>
      </form>` : ''}

      <form class="bloque" id="fHucha">
        <h2>Huchas</h2>
        <p class="bloque__sub">Dinero que apartas para algo: un viaje, el colchón, el coche.</p>
        ${huchas.length ? `<ul class="huchas">${huchas.map(x => {
          const r = ritmoHucha(x, h);
          return `<li>
            <div class="huchas__fila"><strong>${esc(x.nombre)}</strong><span>${euros(x.apartado, false)} de ${euros(x.objetivo, false)}</span>
              <button type="button" class="icono-btn" data-borrar-hucha="${esc(x.id)}" aria-label="Quitar ${esc(x.nombre)}">×</button></div>
            ${progreso(+x.apartado, +x.objetivo)}
            <small class="bloque__sub">${+x.apartado >= +x.objetivo ? '¡Conseguido!' : r ? `Aparta ${euros(r.alMes)} al mes para llegar en ${nombreMes(x.fecha.slice(0, 7))}.` : `Te faltan ${euros(x.objetivo - x.apartado)}.`}</small>
            <div class="alta">
              <input type="number" step="0.01" inputmode="decimal" placeholder="50" data-cant-hucha="${esc(x.id)}" aria-label="Cantidad para ${esc(x.nombre)}">
              <button type="button" class="btn btn--secondary" data-meter-hucha="${esc(x.id)}">Meter</button>
              <button type="button" class="btn btn--secondary" data-sacar-hucha="${esc(x.id)}">Sacar</button>
            </div>
          </li>`;
        }).join('')}</ul>` : ''}
        <div class="field-row">
          <label class="field"><span>Para qué</span><input name="nombre" required placeholder="Viaje a Japón" autocomplete="off"></label>
          <label class="field"><span>Objetivo (€)</span><input name="objetivo" type="number" min="1" step="1" inputmode="numeric" required placeholder="1200"></label>
        </div>
        <label class="field"><span>Para cuándo <small>opcional</small></span><input name="fecha" type="date" min="${h}"></label>
        <button class="btn btn--secondary" type="submit">Crear hucha</button>
      </form>
    </section>

    <section class="wrap graficos">
      ${grafico({
        titulo: 'Ingresos y gastos', etiquetas, detalle, fmt,
        series: [{ nombre: 'Ingresos', clase: 'c-ing', valores: meses.map(m => m.ingresos) }, { nombre: 'Gastos', clase: 'c-gas', valores: meses.map(m => m.gastos) }],
      })}
      ${grafico({ titulo: 'Ahorro neto mensual', etiquetas, detalle, fmt, porSigno: true, series: [{ nombre: 'Ahorro neto', valores: meses.map(m => m.neto) }] })}
      <figure class="graf">
        <figcaption class="graf__head"><h3>Gastos por categoría en ${nombre}</h3></figcaption>
        ${cats.length ? reparto(cats.map(c => ({ nombre: c.categoria, valor: c.total })), v => euros(v)) : '<p class="bloque__vacio">Sin gastos este mes.</p>'}
      </figure>
    </section>

    <section class="wrap movimientos">
      <h2>Movimientos de ${nombre}</h2>
      ${delMes.length ? `<ul>${delMes.map(m => `
        <li class="mov">
          <span class="mov__fecha">${aFecha(m.fecha).getDate()}</span>
          <span class="mov__texto"><strong>${esc(m.concepto || cap(m.categoria))}</strong>
            <input class="revision__cat mov__cat" data-cat-mov="${esc(m.id)}" list="categorias" value="${esc(m.categoria)}" aria-label="Categoría de ${esc(m.concepto || m.categoria)}"></span>
          <span class="mov__importe ${esTransferencia(m) ? '' : m.tipo === 'ingreso' ? 'cifra--pos' : ''}">${esTransferencia(m) ? '⇄ ' : ''}${m.tipo === 'ingreso' ? '+' : '−'}${euros(m.importe)}</span>
          <button type="button" class="icono-btn" data-borrar-mov=""${esc(m.id)}" aria-label="Borrar ${esc(m.concepto || m.categoria)}">×</button>
        </li>`).join('')}</ul>` : '<p class="bloque__vacio">Nada apuntado este mes. También puedes decírselo a Jarvis: «he gastado 30 € en el súper».</p>'}
    </section>`);

  raiz.querySelector('#fRecorte')?.addEventListener('change', e => {
    const total = [...e.currentTarget.querySelectorAll('[name=r]:checked')].reduce((t, c) => t + recortables[c.value].anual, 0);
    raiz.querySelector('#ahorroRecorte').innerHTML = total
      ? `Ahorrarías <strong class="cifra--pos">${euros(total, false)}</strong> al año (${euros(total / 12)} al mes).`
      : 'Marca algo para ver cuánto ahorrarías.';
  });
  const fMov = raiz.querySelector('#fMov');
  fMov.addEventListener('change', e => {
    if (e.target.name === 'tipo') fMov.categoria.placeholder = e.target.value === 'gasto' ? 'súper' : 'nómina';
  });
  fMov.addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(fMov));
    await store.guardarFila('movimientos', {
      tipo: d.tipo, importe: Math.round(+d.importe * 100) / 100, fecha: d.fecha,
      categoria: d.categoria.trim().toLowerCase() || 'otros', concepto: d.concepto.trim(),
      ...(d.cuenta_id && { cuenta_id: d.cuenta_id }),
    });
    toast(d.tipo === 'gasto' ? 'Gasto apuntado' : 'Ingreso apuntado');
    if (mesDe(d.fecha) !== mes) location.hash = ruta(mesDe(d.fecha));
    else vistaDinero(q);
  }));
  raiz.querySelector('#fPresupuesto').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    await store.savePerfil({ presupuesto: +e.target.presupuesto.value || null });
    toast('Presupuesto guardado');
    vistaDinero(q);
  }));
  raiz.querySelector('#fFijo').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const dia = Math.min(31, Math.max(1, Math.round(+d.dia)));
    await store.guardarFila('recurrentes', {
      tipo: d.tipo, importe: Math.round(+d.importe * 100) / 100, dia, ultimo: ultimoAlCrear(dia, h),
      categoria: d.categoria.trim().toLowerCase() || 'otros', concepto: d.concepto.trim(),
      ...(d.cuenta_id && { cuenta_id: d.cuenta_id }),
    });
    toast(dia <= +h.slice(8) ? 'Fijo guardado: se apunta solo desde el mes que viene' : `Fijo guardado: se apunta solo el día ${dia}`);
    vistaDinero(q);
  }));
  raiz.querySelector('#fCuenta').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const importe = Math.round(+d.saldo * 100) / 100;
    // Ajustar = el saldo de hoy pasa a ser la nueva base; lo de antes de hoy ya está dentro.
    const c = await store.guardarFila('cuentas', cuenta ? { ...cuenta, saldo_inicial: importe, desde: h } : { nombre: d.nombre.trim(), saldo_inicial: importe, desde: h });
    toast(cuenta ? 'Saldo ajustado' : 'Cuenta creada');
    if (cuenta) vistaDinero(q); else location.hash = ruta(mes, c.id);
  }));
  extracto(raiz.querySelector('#fExtracto'), { todos, cuentas, usadas, alGuardar: () => vistaDinero(q) });
  raiz.querySelector('#fTransferencia')?.addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (d.de === d.a) return toast('Elige dos cuentas distintas.');
    const importe = Math.round(+d.importe * 100) / 100;
    const nombre = id => cuentas.find(c => c.id === id).nombre;
    await store.insertarFilas('movimientos', [
      { tipo: 'gasto', importe, fecha: d.fecha, categoria: TRANSFERENCIA, concepto: `A ${nombre(d.a)}`, cuenta_id: d.de },
      { tipo: 'ingreso', importe, fecha: d.fecha, categoria: TRANSFERENCIA, concepto: `De ${nombre(d.de)}`, cuenta_id: d.a },
    ]);
    toast(`${euros(importe)} de ${nombre(d.de)} a ${nombre(d.a)}`);
    vistaDinero(q);
  }));
  raiz.querySelector('#fHucha').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    await store.guardarFila('huchas', { nombre: d.nombre.trim(), objetivo: Math.round(+d.objetivo * 100) / 100, fecha: d.fecha || null });
    toast('Hucha creada');
    vistaDinero(q);
  }));
  // Corregir la categoría de un movimiento: se guarda al salir del campo y la memoria de categorías la aprende.
  raiz.addEventListener('change', seguro(async e => {
    const id = e.target.dataset?.catMov;
    const m = id && todos.find(x => x.id === id);
    const categoria = e.target.value?.trim().toLowerCase();
    if (!m || !categoria || categoria === m.categoria) return;
    await store.guardarFila('movimientos', { ...m, categoria });
    toast(`Categoría cambiada a «${categoria}»`);
    vistaDinero(q);
  }));
  raiz.addEventListener('click', seguro(async e => {
    const borrar = e.target.closest('[data-borrar-cuenta]')?.dataset.borrarCuenta;
    if (borrar) {
      if (!confirm('¿Quitar esta cuenta? Sus movimientos no se borran: pasan a la cuenta principal.')) return;
      await store.borrarFila('cuentas', borrar);
      return borrar === cuenta?.id ? (location.hash = ruta(mes, null)) : vistaDinero(q);
    }
    const hucha = e.target.closest('[data-meter-hucha], [data-sacar-hucha], [data-borrar-hucha]');
    if (hucha) {
      const { meterHucha, sacarHucha, borrarHucha } = hucha.dataset;
      if (borrarHucha) {
        if (!confirm('¿Quitar esta hucha? El dinero no se mueve: solo deja de estar apartado.')) return;
        await store.borrarFila('huchas', borrarHucha);
        return vistaDinero(q);
      }
      const x = huchas.find(y => y.id === (meterHucha || sacarHucha));
      const cant = Math.round(Math.abs(+raiz.querySelector(`[data-cant-hucha="${x.id}"]`).value) * 100) / 100;
      if (!cant) return toast('Escribe una cantidad.');
      await store.guardarFila('huchas', { ...x, apartado: Math.max(0, Math.round((+x.apartado + (meterHucha ? cant : -cant)) * 100) / 100) });
      return vistaDinero(q);
    }
    const fijo = e.target.closest('[data-borrar-fijo]')?.dataset.borrarFijo;
    if (fijo) {
      if (!confirm('¿Quitar este fijo? Lo ya apuntado se queda.')) return;
      await store.borrarFila('recurrentes', fijo);
      return vistaDinero(q);
    }
    const id = e.target.closest('[data-borrar-mov]')?.dataset.borrarMov;
    if (!id) return;
    // Una transferencia hecha aquí son dos movimientos: se borran juntos para que los saldos cuadren.
    const pareja = otraMitad(todos.find(x => x.id === id), todos, cuentas);
    if (!confirm(pareja ? '¿Borrar esta transferencia? Se borra también su otra mitad en la otra cuenta.' : '¿Borrar este movimiento?')) return;
    await store.borrarFila('movimientos', id);
    if (pareja) await store.borrarFila('movimientos', pareja.id);
    vistaDinero(q);
  }));
}

// Importar extracto: el archivo va a la IA, que devuelve los movimientos; se revisan aquí y se guardan.
// Excel se pasa a CSV en el navegador; PDF va tal cual (Gemini lo lee); CSV y texto, como texto.
async function leerArchivo(f) {
  if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
    if (f.size > 3e6) throw new Error('El PDF pesa más de 3 MB: baja el extracto de un mes, o en CSV o Excel.');
    return { pdf: await store.blobToDataURL(f) };
  }
  if (/\.xlsx?$/i.test(f.name)) {
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const libro = XLSX.read(await f.arrayBuffer());
    return { texto: libro.SheetNames.map(n => XLSX.utils.sheet_to_csv(libro.Sheets[n])).join('\n') };
  }
  return { texto: await f.text() };
}

function extracto(form, { todos, cuentas, usadas, alGuardar }) {
  const $rev = form.querySelector('#revision');
  let filas = [];
  form.addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true; btn.textContent = 'Leyendo…';
    try {
      const { movimientos = [] } = await store.ia({ tarea: 'extracto', categorias: usadas, ...(await leerArchivo(form.archivo.files[0])) });
      const cuenta = form.cuenta_id?.value || null;
      const recordadas = categoriasRecordadas(todos);
      // La IA puede equivocarse de formato: solo pasa lo que tiene fecha válida e importe positivo.
      const validos = movimientos
        .filter(m => fechaValida(m.fecha) && +m.importe > 0 && ['gasto', 'ingreso'].includes(m.tipo))
        .map(m => ({
          fecha: m.fecha, tipo: m.tipo, importe: Math.round(+m.importe * 100) / 100, concepto: String(m.concepto ?? '').trim().slice(0, 120),
          categoria: recordadas.get(clave(m)) ?? (String(m.categoria ?? '').trim().toLowerCase() || 'otros'),
          ...(cuenta && { cuenta_id: cuenta }),
        }));
      filas = marcarRepetidos(validos, deCuenta(todos, cuenta, cuentas));
      pintarRevision();
    } finally {
      btn.disabled = false; btn.textContent = 'Leer extracto';
    }
  }));

  function pintarRevision() {
    const repes = filas.filter(f => f.repetido).length;
    $rev.innerHTML = filas.length ? `
      <p class="bloque__sub">${plural(filas.length, 'movimiento', 'movimientos')} en el extracto${repes ? `; ${plural(repes, 'ya estaba apuntado', 'ya estaban apuntados')} y no se marca${repes === 1 ? '' : 'n'}` : ''}. Repasa las categorías.</p>
      <ul class="fijos">${filas.map((f, i) => `
        <li class="mov recorte">
          <input type="checkbox" data-fila="${i}" ${f.repetido ? '' : 'checked'} aria-label="Importar ${esc(f.concepto)}">
          <span class="mov__fecha">${aFecha(f.fecha).getDate()}</span>
          <span class="mov__texto"><strong>${esc(f.concepto || '—')}</strong>
            <small>${f.repetido ? 'Ya apuntado · ' : ''}${fechaCorta(f.fecha)}</small>
            <input class="revision__cat" data-cat="${i}" list="categorias" value="${esc(f.categoria)}" aria-label="Categoría de ${esc(f.concepto)}"></span>
          <span class="mov__importe ${f.tipo === 'ingreso' ? 'cifra--pos' : ''}">${f.tipo === 'ingreso' ? '+' : '−'}${euros(f.importe)}</span>
        </li>`).join('')}</ul>
      <button type="button" class="btn btn--primary" id="guardarExtracto">Guardar los marcados</button>`
      : '<p class="bloque__vacio">No he encontrado movimientos en ese archivo.</p>';
  }

  $rev.addEventListener('click', seguro(async e => {
    if (e.target.id !== 'guardarExtracto') return;
    const elegidos = filas.flatMap(({ repetido, ...f }, i) => ($rev.querySelector(`[data-fila="${i}"]`).checked
      ? [{ ...f, categoria: $rev.querySelector(`[data-cat="${i}"]`).value.trim().toLowerCase() || 'otros' }] : []));
    if (!elegidos.length) return toast('No hay nada marcado.');
    e.target.disabled = true;
    try {
      await store.insertarFilas('movimientos', elegidos);
    } catch (err) {
      e.target.disabled = false;
      throw err;
    }
    toast(plural(elegidos.length, 'movimiento importado', 'movimientos importados'));
    alGuardar();
  }));
}

/* ---------- Día: tareas, hábitos y rutinas ---------- */

const MOMENTOS_HABITO = [['mañana', 'Rutina de mañana'], ['tarde', 'Por la tarde'], ['noche', 'Rutina de noche'], ['cualquiera', 'En cualquier momento']];
const LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

// Mapa de calor de las últimas 12 semanas: qué parte de los hábitos que tocaban se cumplió cada día.
function calorHabitos(habitos, h) {
  const lunes = sumarDias(h, -diaSemanaIdx(h) - 7 * 11);
  const celdas = Array.from({ length: 84 }, (_, i) => {
    const d = sumarDias(lunes, i);
    if (d > h) return '<span class="calor__celda calor__celda--futuro"></span>';
    const tocan = habitos.filter(x => d >= x.creado.slice(0, 10) && tocaHabito(x, d));
    const hechos = tocan.filter(x => x.hechos?.includes(d)).length;
    const nivel = !tocan.length ? 0 : Math.ceil((hechos / tocan.length) * 4);
    const txt = `${fechaCorta(d)}: ${tocan.length ? `${hechos} de ${tocan.length}` : 'nada que hacer'}`;
    return `<span class="calor__celda n${nivel}" role="img" aria-label="${txt}" title="${txt}"></span>`;
  });
  return `
  <figure class="graf calor">
    <figcaption class="graf__head"><h3>Últimas 12 semanas</h3>
      <span class="calor__escala" aria-hidden="true">Menos ${[0, 1, 2, 3, 4].map(n => `<span class="calor__celda n${n}"></span>`).join('')} Más</span></figcaption>
    <div class="calor__grid">
      <div class="calor__dias" aria-hidden="true">${LETRAS.map(l => `<span>${l}</span>`).join('')}</div>
      <div class="calor__celdas">${celdas.join('')}</div>
    </div>
  </figure>`;
}

// Los últimos 7 días de un hábito: hecho, no hecho o no tocaba.
const tira = (x, h) => `<span class="tira" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => {
  const d = sumarDias(h, i - 6);
  return `<i class="${!tocaHabito(x, d) ? 'tira--no' : x.hechos?.includes(d) ? 'tira--si' : ''}"></i>`;
}).join('')}</span>`;

export async function vistaDia(q) {
  const h = hoy();
  const fecha = fechaValida(q.get('d')) ? q.get('d') : h;
  const [tareas, habitos] = await Promise.all([store.filas('tareas'), store.filas('habitos')]);
  const delDia = tareas.filter(t => t.fecha === fecha).sort(ordenTareas);
  const atrasadas = fecha === h ? tareas.filter(t => t.fecha && t.fecha < h && !t.hecha).sort((a, b) => a.fecha.localeCompare(b.fecha)) : [];
  const bandeja = tareas.filter(t => !t.fecha && !t.hecha);

  const raiz = pintar(`
    <section class="page-head wrap">
      <h1>Día</h1>
      ${navFecha('dia', fecha)}
    </section>

    <section class="wrap salud-grid">
      <article class="bloque">
        <header class="bloque__head"><h2>Plan del día</h2><span class="bloque__dato">${delDia.filter(t => t.hecha).length}/${delDia.length}</span></header>
        ${delDia.length ? `<ul class="tareas tareas--linea">${delDia.map(t => filaTarea(t)).join('')}</ul>`
          : '<p class="bloque__vacio">Nada planificado. Añade tareas con hora para ver tu día en orden, o pídeselo a Jarvis: «organízame el día».</p>'}
        ${formTarea(fecha)}
        ${atrasadas.length ? `
          <div class="atrasadas">
            <header class="bloque__head"><h3>Pendientes de días anteriores</h3>
              <button type="button" class="btn-texto" id="todasHoy">Pasar todas a hoy</button></header>
            <ul class="tareas">${atrasadas.map(t => filaTarea(t, { mover: 'A hoy' })).join('')}</ul>
          </div>` : ''}
      </article>

      <article class="bloque">
        <header class="bloque__head"><h2>Bandeja</h2><span class="bloque__dato">${bandeja.length}</span></header>
        <p class="bloque__sub">Lo que tienes que hacer algún día. Pásalo al día cuando toque.</p>
        ${bandeja.length ? `<ul class="tareas">${bandeja.map(t => filaTarea(t, { mover: fecha === h ? 'A hoy' : 'A este día' })).join('')}</ul>` : ''}
        ${formTarea(null, false)}
      </article>
    </section>

    <section class="wrap">
      <div class="seccion-head"><h2>Hábitos y rutinas</h2></div>
      ${habitos.length ? MOMENTOS_HABITO.map(([m, titulo]) => {
        const grupo = habitos.filter(x => x.momento === m);
        return grupo.length ? `
        <article class="bloque rutina">
          <h3>${titulo}</h3>
          <ul class="habitos">${grupo.map(x => {
            const pct = cumplimiento(x, h);
            return `
            <li class="habito">
              ${tocaHabito(x, fecha) ? chipHabito(x, fecha) : `<span class="habito-chip habito-chip--off"><span>${esc(x.nombre)}</span><small>hoy no toca</small></span>`}
              <span class="habito__datos">${tira(x, h)}<small>${pct == null ? 'nuevo' : `${pct} % en 30 días`}</small></span>
              <button type="button" class="icono-btn" data-borrar-habito="${esc(x.id)}" aria-label="Borrar ${esc(x.nombre)}">×</button>
            </li>`;
          }).join('')}</ul>
        </article>` : '';
      }).join('') : '<p class="bloque__vacio">Empieza con uno pequeño: «beber un vaso de agua al levantarme», «leer 10 minutos».</p>'}

      <form class="bloque" id="fHabito">
        <h3>Nuevo hábito</h3>
        <div class="field-row">
          <label class="field"><span>Nombre</span><input name="nombre" required placeholder="Leer 20 minutos"></label>
          <label class="field"><span>Momento</span>
            <select name="momento">${MOMENTOS_HABITO.map(([m, t]) => `<option value="${m}">${t}</option>`).join('')}</select></label>
        </div>
        <fieldset class="field"><legend>Días</legend>
          <div class="dias-semana">${LETRAS.map((l, i) => `<label><input type="checkbox" name="dias" value="${i}" checked><span>${l}</span></label>`).join('')}</div>
        </fieldset>
        <button class="btn btn--primary" type="submit">Crear hábito</button>
      </form>

      ${habitos.length ? calorHabitos(habitos, h) : ''}
    </section>`);

  enlazarDia(raiz, { tareas, habitos, fecha, repintar: () => vistaDia(q) });
  raiz.querySelector('#todasHoy')?.addEventListener('click', seguro(async () => {
    await Promise.all(atrasadas.map(t => store.guardarFila('tareas', { ...t, fecha: h })));
    toast(`${plural(atrasadas.length, 'tarea pasada', 'tareas pasadas')} a hoy`);
    vistaDia(q);
  }));
  raiz.querySelector('#fHabito').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const dias = f.getAll('dias').map(Number);
    if (!dias.length) return toast('Elige al menos un día');
    await store.guardarFila('habitos', { nombre: f.get('nombre').trim(), momento: f.get('momento'), dias });
    toast('Hábito creado');
    vistaDia(q);
  }));
  raiz.addEventListener('click', seguro(async e => {
    const id = e.target.closest('[data-borrar-habito]')?.dataset.borrarHabito;
    if (!id || !confirm('¿Borrar este hábito y todo su historial?')) return;
    await store.borrarFila('habitos', id);
    vistaDia(q);
  }));
}

/* ---------- Salud: pasos, comidas, entreno y rutina ---------- */

const NIVELES = { principiante: 'Principiante (menos de 1 año)', intermedio: 'Intermedio (1-3 años)', avanzado: 'Avanzado (más de 3 años)' };
const MATERIAL = { gimnasio: 'Gimnasio completo', casa: 'Mancuernas y banco en casa', nada: 'Sin material (peso corporal)' };
const primerNumero = s => parseInt(String(s).match(/\d+/)?.[0] ?? '', 10) || null;

export async function vistaSalud(q) {
  const h = hoy();
  const fecha = fechaValida(q.get('d')) ? q.get('d') : h;
  const [perfil, dias, ingestas, entrenos, plan, recetas] = await Promise.all([
    store.getPerfil(), store.filas('dias', 'fecha'), store.filas('ingestas'), store.filas('entrenos'), store.comidas(fecha, fecha), store.list(),
  ]);
  const p = perfil;
  const dia = dias.find(d => d.fecha === fecha) ?? {};
  const n = necesidades(p);
  const objPasos = p.objetivo_pasos ?? 10000;
  const comidasDia = ingestas.filter(i => i.fecha === fecha);
  const entrenoDia = entrenos.filter(e => e.fecha === fecha);
  const kcal = sum(comidasDia, 'kcal'), prot = sum(comidasDia, 'proteinas');
  const rutina = p.rutina;
  const porId = new Map(recetas.map(r => [r.id, r]));
  const planSinApuntar = plan.filter(c => porId.has(c.receta_id) && !comidasDia.some(i => i.receta_id === c.receta_id));
  const ultimos14 = Array.from({ length: 14 }, (_, i) => sumarDias(fecha, i - 13));
  const pesos = serieDePeso(dias, fecha);
  const pasosDe = d => dias.find(x => x.fecha === d)?.pasos ?? 0;
  const conocidos = [...new Set([...(rutina?.dias ?? []).flatMap(d => d.ejercicios.map(x => x.nombre)), ...entrenos.map(e => e.ejercicio)])];
  // La última vez que hiciste un ejercicio antes de este día: para saber cuánto subir.
  const ultimaVez = nombre => entrenos.filter(e => e.ejercicio.toLowerCase() === nombre.toLowerCase() && e.fecha < fecha)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  const resumenSerie = e => [e.series && e.reps ? `${e.series} × ${e.reps}` : e.series ? `${e.series} series` : '', e.kg ? `${numero(e.kg)} kg` : '', e.minutos ? `${e.minutos} min` : ''].filter(Boolean).join(', ');
  const diaRutina = Math.max(0, Math.min(+(q.get('r') ?? 0) || 0, (rutina?.dias?.length ?? 1) - 1));

  const raiz = pintar(`
    <section class="page-head wrap">
      <h1>Salud</h1>
      ${navFecha('salud', fecha)}
      <nav class="anclas" aria-label="Secciones de salud">
        <button type="button" class="etiqueta" data-ancla="comidas">Comidas</button>
        <button type="button" class="etiqueta" data-ancla="entreno">Entreno</button>
        <button type="button" class="etiqueta" data-ancla="rutina">Mi rutina</button>
      </nav>
    </section>

    <section class="cifras wrap">
      <div class="cifra-tile"><span>Pasos</span><strong>${numero(dia.pasos ?? 0)}</strong>${progreso(dia.pasos ?? 0, objPasos)}<small>de ${numero(objPasos)}</small></div>
      <div class="cifra-tile"><span>Calorías</span><strong>${numero(kcal)}</strong>${n ? `${progreso(kcal, n.kcal, kcal > n.kcal * 1.05 ? 'progreso--neg' : '')}<small>de ${numero(n.kcal)} kcal</small>` : '<small>Rellena tu perfil para ver tu objetivo</small>'}</div>
      <div class="cifra-tile"><span>Proteína</span><strong>${numero(prot)} g</strong>${n ? `${progreso(prot, n.proteinas)}<small>de ${n.proteinas} g</small>` : ''}</div>
      <div class="cifra-tile"><span>Entreno</span><strong>${entrenoDia.length}</strong><small>${entrenoDia.length === 1 ? 'ejercicio apuntado' : 'ejercicios apuntados'}</small></div>
    </section>

    <section class="wrap salud-grid">
      <form class="bloque" id="fDia">
        <h2>Registro del día</h2>
        <div class="field-row">
          <label class="field"><span>Pasos</span><input name="pasos" type="number" min="0" inputmode="numeric" value="${dia.pasos ?? ''}"></label>
          <label class="field"><span>Sueño <small>horas</small></span><input name="sueno" type="number" min="0" max="24" step="0.5" inputmode="decimal" value="${dia.sueno ?? ''}"></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Peso <small>kg</small></span><input name="peso" type="number" min="30" max="300" step="0.1" inputmode="decimal" value="${dia.peso ?? ''}"></label>
          <label class="field"><span>Objetivo de pasos</span><input name="objetivo_pasos" type="number" min="1000" step="500" inputmode="numeric" value="${objPasos}"></label>
        </div>
        <button class="btn btn--primary" type="submit">Guardar</button>
      </form>
      <div class="bloque">
        ${grafico({
          titulo: 'Pasos de los últimos 14 días', fmt: v => numero(Math.round(v)),
          etiquetas: ultimos14.map(d => String(aFecha(d).getDate())), detalle: ultimos14.map(fechaCorta),
          series: [{ nombre: 'Pasos', clase: 'c-pasos', valores: ultimos14.map(pasosDe) }],
          meta: { valor: objPasos, nombre: 'Objetivo' },
        })}
      </div>
      ${pesos.length > 1 ? `<div class="bloque">${linea({
        titulo: 'Peso de los últimos 6 meses', fmt: v => `${numero(Math.round(v * 10) / 10)} kg`,
        puntos: pesos.map(x => ({ fecha: x.fecha, valor: x.peso })),
      })}</div>` : ''}
    </section>

    <section class="wrap" id="comidas">
      <div class="seccion-head"><h2>Comidas</h2>${n ? `<span class="bloque__dato">Te quedan ${numero(Math.max(0, n.kcal - kcal))} kcal</span>` : ''}</div>
      <div class="salud-grid">
        <div class="bloque">
          ${comidasDia.length ? MOMENTOS.map(m => {
            const del = comidasDia.filter(i => i.momento === m);
            return del.length ? `<h3 class="slot-titulo">${cap(m)}</h3><ul class="registro">${del.map(i => `
              <li><span>${esc(i.texto)}</span><small>${[i.kcal != null ? `${numero(i.kcal)} kcal` : '', i.proteinas != null ? `${i.proteinas} g de proteína` : ''].filter(Boolean).join(', ')}</small>
                <button type="button" class="icono-btn" data-borrar-ingesta="${esc(i.id)}" aria-label="Borrar ${esc(i.texto)}">×</button></li>`).join('')}</ul>` : '';
          }).join('') : '<p class="bloque__vacio">Nada apuntado. Escribe lo que has comido y la IA calcula las calorías.</p>'}
          ${planSinApuntar.length ? `
            <h3 class="slot-titulo">De tu semana</h3>
            <ul class="registro">${planSinApuntar.map(c => `
              <li><span>${esc(porId.get(c.receta_id).titulo)}</span><small>${cap(c.momento)}</small>
                <button type="button" class="btn-texto" data-apuntar-receta="${esc(c.receta_id)}" data-momento="${c.momento}">Apuntar</button></li>`).join('')}</ul>` : ''}
        </div>
        <form class="bloque" id="fComida">
          <h3>Apuntar comida</h3>
          <label class="field"><span>Qué has comido</span>
            <textarea name="texto" rows="2" required placeholder="2 huevos revueltos, una tostada con aceite y un café con leche"></textarea></label>
          <div class="field-row">
            <label class="field"><span>Momento</span>
              <select name="momento">${MOMENTOS.map(m => `<option value="${m}" ${m === momentoAhora() ? 'selected' : ''}>${cap(m)}</option>`).join('')}</select></label>
            <label class="field"><span>Kcal <small>vacío: IA</small></span><input name="kcal" type="number" min="0" inputmode="numeric"></label>
          </div>
          <label class="field"><span>Proteína <small>g, vacío: IA</small></span><input name="proteinas" type="number" min="0" inputmode="numeric"></label>
          <p class="importar__estado" id="estadoComida" role="status"></p>
          <button class="btn btn--primary" type="submit">Guardar</button>
        </form>
      </div>
    </section>

    <section class="wrap" id="entreno">
      <div class="seccion-head"><h2>Entreno</h2></div>
      <div class="salud-grid">
        <div class="bloque">
          ${entrenoDia.length ? `<ul class="registro">${entrenoDia.map(e => `
            <li><span>${esc(e.ejercicio)}</span><small>${resumenSerie(e)}</small>
              <button type="button" class="icono-btn" data-borrar-entreno="${esc(e.id)}" aria-label="Borrar ${esc(e.ejercicio)}">×</button></li>`).join('')}</ul>`
            : '<p class="bloque__vacio">Sin ejercicios apuntados este día.</p>'}
          ${rutina?.dias?.length ? `
            <h3 class="slot-titulo">Seguir mi rutina</h3>
            <div class="segmented" role="radiogroup" aria-label="Día de la rutina">${rutina.dias.map((d, i) => `
              <label><input type="radio" name="diaRutina" value="${i}" ${i === diaRutina ? 'checked' : ''}><span>${esc(d.nombre.split(':')[0])}</span></label>`).join('')}
            </div>
            <ul class="hoy-rutina">${rutina.dias[diaRutina].ejercicios.map((x, i) => {
              const u = ultimaVez(x.nombre);
              return `
              <li>
                <div><strong>${esc(x.nombre)}</strong><small>${x.series} × ${esc(x.reps)}${u ? `. La última vez: ${resumenSerie(u)}` : ''}</small></div>
                <form class="hoy-rutina__form" data-ej="${i}">
                  <input name="series" type="number" min="1" value="${x.series}" aria-label="Series de ${esc(x.nombre)}" inputmode="numeric">
                  <input name="reps" type="number" min="1" value="${primerNumero(x.reps) ?? ''}" aria-label="Repeticiones de ${esc(x.nombre)}" inputmode="numeric">
                  <input name="kg" type="number" min="0" step="0.5" value="${u?.kg ?? ''}" placeholder="kg" aria-label="Kilos en ${esc(x.nombre)}" inputmode="decimal">
                  <button class="btn btn--secondary" type="submit">Hecho</button>
                </form>
              </li>`;
            }).join('')}</ul>` : ''}
        </div>
        <form class="bloque" id="fEntreno">
          <h3>Apuntar ejercicio</h3>
          <label class="field"><span>Ejercicio</span><input name="ejercicio" list="ejercicios" required placeholder="Press de banca, correr, yoga…"></label>
          <datalist id="ejercicios">${conocidos.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
          <div class="field-row">
            <label class="field"><span>Series</span><input name="series" type="number" min="1" inputmode="numeric"></label>
            <label class="field"><span>Reps</span><input name="reps" type="number" min="1" inputmode="numeric"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Kilos</span><input name="kg" type="number" min="0" step="0.5" inputmode="decimal"></label>
            <label class="field"><span>Minutos</span><input name="minutos" type="number" min="1" inputmode="numeric"></label>
          </div>
          <button class="btn btn--primary" type="submit">Guardar</button>
        </form>
      </div>
    </section>

    <section class="wrap" id="rutina">
      <div class="seccion-head"><h2>Mi rutina</h2>${rutina?.creada ? `<span class="bloque__dato">Creada el ${fechaCorta(rutina.creada)}</span>` : ''}</div>
      <div class="salud-grid">
        <form class="bloque" id="fPerfil">
          <h3>Tus datos</h3>
          <label class="field"><span>Cómo te llamo</span><input name="nombre" value="${esc(p.nombre ?? '')}" placeholder="Tu nombre"></label>
          <div class="field-row">
            <label class="field"><span>Altura <small>cm</small></span><input name="altura" type="number" min="100" max="250" inputmode="numeric" value="${p.altura ?? ''}"></label>
            <label class="field"><span>Peso <small>kg</small></span><input name="peso" type="number" min="30" max="300" step="0.1" inputmode="decimal" value="${p.peso ?? ''}"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Edad</span><input name="edad" type="number" min="12" max="100" inputmode="numeric" value="${p.edad ?? ''}"></label>
            <label class="field"><span>Sexo</span><select name="sexo">
              <option value="hombre" ${p.sexo !== 'mujer' ? 'selected' : ''}>Hombre</option><option value="mujer" ${p.sexo === 'mujer' ? 'selected' : ''}>Mujer</option></select></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Días de gimnasio</span><select name="dias_gym">${[0, 1, 2, 3, 4, 5, 6].map(d => `<option value="${d}" ${d === (p.dias_gym ?? 3) ? 'selected' : ''}>${d === 0 ? 'Ninguno (en casa)' : `${plural(d, 'día', 'días')} a la semana`}</option>`).join('')}</select></label>
            <label class="field"><span>Minutos por sesión</span><input name="minutos" type="number" min="15" max="180" step="5" inputmode="numeric" value="${p.minutos ?? 60}"></label>
          </div>
          <label class="field"><span>Objetivo</span><select name="objetivo">${Object.entries(OBJETIVOS).map(([k, o]) => `<option value="${k}" ${k === (p.objetivo ?? 'mantener') ? 'selected' : ''}>${o.nombre}</option>`).join('')}</select></label>
          <div class="field-row">
            <label class="field"><span>Nivel</span><select name="nivel">${Object.entries(NIVELES).map(([k, t]) => `<option value="${k}" ${k === (p.nivel ?? 'principiante') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
            <label class="field"><span>Material</span><select name="material">${Object.entries(MATERIAL).map(([k, t]) => `<option value="${k}" ${k === (p.material ?? 'gimnasio') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          </div>
          <label class="field"><span>Lesiones o preferencias <small>opcional</small></span>
            <textarea name="notas" rows="2" placeholder="Me molesta la rodilla derecha; odio la elíptica…">${esc(p.notas ?? '')}</textarea></label>
          ${n ? `<dl class="mini-datos mini-datos--4">
            <div><dt>IMC</dt><dd>${String(n.imc).replace('.', ',')}</dd></div>
            <div><dt>Mantenimiento</dt><dd>${numero(n.mantenimiento)} kcal</dd></div>
            <div><dt>Tu objetivo</dt><dd>${numero(n.kcal)} kcal</dd></div>
            <div><dt>Proteína</dt><dd>${n.proteinas} g al día</dd></div>
          </dl>` : ''}
          <p class="importar__estado" id="estadoRutina" role="status"></p>
          <div class="form__acciones">
            <button class="btn btn--secondary" type="submit" name="accion" value="guardar">Guardar datos</button>
            <button class="btn btn--primary" type="submit" name="accion" value="generar">${rutina ? 'Generar otra rutina' : 'Crear mi rutina con IA'}</button>
          </div>
        </form>

        ${rutina?.dias ? `
        <div class="rutina-plan">
          <p class="rutina-plan__resumen">${esc(rutina.resumen)}</p>
          ${rutina.dias.map(d => `
            <article class="bloque">
              <h3>${esc(d.nombre)}</h3>
              <p class="bloque__sub">${esc(d.enfoque)}</p>
              <div class="tabla-scroll"><table class="tabla-rutina">
                <thead><tr><th scope="col">Ejercicio</th><th scope="col">Series</th><th scope="col">Reps</th><th scope="col">Descanso</th></tr></thead>
                <tbody>${d.ejercicios.map(x => `
                  <tr><th scope="row">${esc(x.nombre)}${x.nota ? `<small>${esc(x.nota)}</small>` : ''}</th>
                    <td>${x.series}</td><td>${esc(x.reps)}</td><td>${x.descanso_s} s</td></tr>`).join('')}</tbody>
              </table></div>
            </article>`).join('')}
          <article class="bloque">
            <h3>Cardio</h3><p>${esc(rutina.cardio)}</p>
            <h3>Cómo progresar</h3><p>${esc(rutina.progresion)}</p>
            <h3>Consejos</h3><ul class="consejos">${rutina.consejos.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
            <p class="bloque__sub">Rutina orientativa generada por IA. Si tienes una lesión o una condición médica, consúltala con un profesional.</p>
          </article>
        </div>` : `
        <div class="bloque">
          <p class="bloque__vacio">Rellena tus datos y pulsa «Crear mi rutina con IA». Tendrás una rutina por días adaptada a tu altura, peso, objetivo, nivel y material, y podrás seguirla desde «Entreno».</p>
        </div>`}
      </div>
    </section>`);

  const repintar = () => vistaSalud(q);
  // Las anclas no usan el hash: el router lo usa para cambiar de página.
  raiz.querySelectorAll('[data-ancla]').forEach(b => b.addEventListener('click', () => {
    document.getElementById(b.dataset.ancla).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }));

  raiz.querySelector('#fDia').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const v = k => (d[k] === '' ? null : +d[k]);
    await store.guardarDia(fecha, { pasos: v('pasos'), sueno: v('sueno'), peso: v('peso') });
    if (+d.objetivo_pasos && +d.objetivo_pasos !== objPasos) await store.savePerfil({ objetivo_pasos: +d.objetivo_pasos });
    toast('Guardado');
    repintar();
  }));

  // Calorías: si no las escribes, las estima la IA.
  const estimar = texto => store.ia({ tarea: 'kcal', texto });
  raiz.querySelector('#fComida').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector('[type=submit]'), estado = raiz.querySelector('#estadoComida');
    const d = Object.fromEntries(new FormData(f));
    let kcalV = d.kcal === '' ? null : +d.kcal, protV = d.proteinas === '' ? null : +d.proteinas;
    btn.disabled = true;
    try {
      if (kcalV == null || protV == null) {
        estado.textContent = 'Calculando con IA…';
        const est = await estimar(d.texto);
        kcalV ??= est.kcal; protV ??= est.proteinas;
      }
      await store.guardarFila('ingestas', { fecha, momento: d.momento, texto: d.texto.trim(), kcal: kcalV, proteinas: protV });
      toast(`Apuntado: ${numero(kcalV)} kcal`);
      repintar();
    } catch (err) {
      estado.textContent = err.message;
      estado.className = 'importar__estado importar__estado--error';
      btn.disabled = false;
    }
  });

  raiz.addEventListener('click', seguro(async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.borrarIngesta) { await store.borrarFila('ingestas', d.borrarIngesta); return repintar(); }
    if (d.borrarEntreno) { await store.borrarFila('entrenos', d.borrarEntreno); return repintar(); }
    if (d.apuntarReceta) {
      const r = porId.get(d.apuntarReceta);
      b.disabled = true;
      b.textContent = 'Calculando…';
      try {
        // Si la receta ya trae sus calorías por ración, no se gasta IA.
        const est = r.kcal != null ? { kcal: r.kcal, proteinas: r.proteinas }
          : await estimar(`Una ración de «${r.titulo}». Ingredientes${r.raciones ? ` para ${r.raciones} raciones` : ''}: ${r.ingredientes.join('; ')}`);
        await store.guardarFila('ingestas', { fecha, momento: d.momento, texto: r.titulo, kcal: est.kcal, proteinas: est.proteinas, receta_id: r.id });
        toast(`Apuntado: ${numero(est.kcal)} kcal`);
        repintar();
      } catch (err) {
        b.disabled = false;
        b.textContent = 'Apuntar';
        throw err;
      }
    }
  }));

  raiz.querySelectorAll('input[name=diaRutina]').forEach(i => i.addEventListener('change', async () => {
    q.set('r', i.value);
    history.replaceState(null, '', `#/salud?${q}`);
    await vistaSalud(q);
    document.getElementById('entreno').scrollIntoView();
  }));
  raiz.querySelectorAll('.hoy-rutina__form').forEach(f => f.addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const x = rutina.dias[diaRutina].ejercicios[+f.dataset.ej];
    const d = Object.fromEntries(new FormData(f));
    await store.guardarFila('entrenos', { fecha, ejercicio: x.nombre, series: +d.series || null, reps: +d.reps || null, kg: d.kg === '' ? null : +d.kg });
    toast(`${x.nombre}: apuntado`);
    repintar();
  })));
  raiz.querySelector('#fEntreno').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const v = k => (d[k] === '' ? null : +d[k]);
    await store.guardarFila('entrenos', { fecha, ejercicio: d.ejercicio.trim(), series: v('series'), reps: v('reps'), kg: v('kg'), minutos: v('minutos') });
    toast('Ejercicio apuntado');
    repintar();
  }));

  raiz.querySelector('#fPerfil').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const f = e.target, estado = raiz.querySelector('#estadoRutina');
    const d = Object.fromEntries(new FormData(f));
    const v = k => (d[k] === '' ? null : +d[k]);
    const nuevo = await store.savePerfil({
      nombre: d.nombre.trim(), altura: v('altura'), peso: v('peso'), edad: v('edad'), sexo: d.sexo,
      dias_gym: +d.dias_gym, minutos: v('minutos') ?? 60, objetivo: d.objetivo, nivel: d.nivel, material: d.material, notas: d.notas.trim(),
    });
    if (e.submitter?.value !== 'generar') { toast('Datos guardados'); return repintar(); }
    const nec = necesidades(nuevo);
    if (!nec) { estado.textContent = 'Para crear la rutina necesito tu altura, tu peso y tu edad.'; return; }
    f.querySelectorAll('button').forEach(b => { b.disabled = true; });
    estado.className = 'importar__estado';
    estado.textContent = 'Diseñando tu rutina… tarda unos segundos.';
    try {
      const { rutina: _anterior, user_id: _id, ...datos } = nuevo;
      const r = await store.ia({ tarea: 'rutina', perfil: { ...datos, objetivo: OBJETIVOS[nuevo.objetivo]?.nombre, material: MATERIAL[nuevo.material] }, necesidades: nec });
      await store.savePerfil({ rutina: { ...r, creada: h } });
      toast('Rutina lista');
      await repintar();
      document.getElementById('rutina').scrollIntoView();
    } catch (err) {
      estado.textContent = err.message;
      estado.className = 'importar__estado importar__estado--error';
      f.querySelectorAll('button').forEach(b => { b.disabled = false; });
    }
  }));
}
