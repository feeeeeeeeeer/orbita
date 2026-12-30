// Panel de vida: Hoy (#/). Dinero, Día y Salud viven en su archivo; aquí se reexportan para app.js.
import * as store from './store.js';
import { MOMENTOS } from './store.js';
import { esc, cap, toast, hoy, fechaCorta, diaSemana, nombreMes, euros, numero } from './util.js';
import { mesDe, resumenMeses, tocaHabito, necesidades } from './calculos.js';
import { pintar, seguro, aplicarFijos, sum, plural, progreso, ordenTareas, filaTarea, formTarea, chipHabito, enlazarDia } from './vida-comun.js';

export { vistaDinero } from './dinero.js';
export { vistaDia } from './dia.js';
export { vistaSalud } from './salud.js';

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
      <a class="link-more" href="#/revision">Revisión de la semana</a>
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
