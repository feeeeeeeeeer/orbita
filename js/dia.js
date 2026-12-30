// Día (#/dia): tareas, bandeja de «algún día», hábitos y rutinas.
import * as store from './store.js';
import { esc, cap, toast, hoy, sumarDias, fechaCorta, fechaValida, euros } from './util.js';
import { diaSemanaIdx, tocaHabito, cumplimiento, progresoMeta } from './calculos.js';
import { pintar, seguro, plural, navFecha, progreso, ordenTareas, filaTarea, formTarea, chipHabito, enlazarDia } from './vida-comun.js';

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
  const [tareas, habitos, metas, huchas] = await Promise.all([
    store.filas('tareas'), store.filas('habitos'),
    store.filas('metas').catch(() => []), store.filas('huchas').catch(() => []), // sin las tablas aún, sin metas
  ]);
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
        ${formTarea(fecha, true, metas)}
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
        ${formTarea(null, false, metas)}
      </article>
    </section>

    <section class="wrap" id="metas">
      <div class="seccion-head"><h2>Metas</h2></div>
      <div class="salud-grid">
        ${metas.map(m => {
          const p = progresoMeta(m, { tareas, habitos, huchas }, h);
          const partes = [
            p.tareas.total ? `${p.tareas.hechas}/${p.tareas.total} tareas` : '',
            p.habitos != null ? `hábitos al ${p.habitos} %` : '',
            p.hucha ? `${euros(p.hucha.apartado, false)} de ${euros(p.hucha.objetivo, false)} ahorrados` : '',
          ].filter(Boolean);
          return `<article class="bloque">
            <header class="bloque__head"><h3>${esc(m.nombre)}</h3><span class="bloque__dato">${p.total} %</span>
              <button type="button" class="icono-btn" data-borrar-meta="${esc(m.id)}" aria-label="Quitar ${esc(m.nombre)}">×</button></header>
            ${progreso(p.total, 100)}
            <p class="bloque__sub">${partes.length ? cap(partes.join(' · ')) : 'Cuélgale tareas o hábitos al crearlos, o una hucha.'}${m.fecha ? ` Para el ${fechaCorta(m.fecha)}.` : ''}</p>
          </article>`;
        }).join('')}
        <form class="bloque" id="fMeta">
          <h3>Nueva meta</h3>
          <p class="bloque__sub">Algo grande que junta tareas, hábitos y ahorro: «correr una media maratón», «mudarme».</p>
          <label class="field"><span>Meta</span><input name="nombre" required placeholder="Correr una media maratón" autocomplete="off"></label>
          <div class="field-row">
            <label class="field"><span>Para cuándo <small>opcional</small></span><input name="fecha" type="date" min="${h}"></label>
            ${huchas.length ? `<label class="field"><span>Hucha <small>opcional</small></span><select name="hucha_id"><option value="">Ninguna</option>${huchas.map(x => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('')}</select></label>` : ''}
          </div>
          <button class="btn btn--secondary" type="submit">Crear meta</button>
        </form>
      </div>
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
          ${metas.length ? `<label class="field"><span>Meta <small>opcional</small></span><select name="meta_id"><option value="">Sin meta</option>${metas.map(m => `<option value="${esc(m.id)}">${esc(m.nombre)}</option>`).join('')}</select></label>` : ''}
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
    await store.guardarFila('habitos', { nombre: f.get('nombre').trim(), momento: f.get('momento'), dias, ...(f.get('meta_id') && { meta_id: f.get('meta_id') }) });
    toast('Hábito creado');
    vistaDia(q);
  }));
  raiz.querySelector('#fMeta').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    await store.guardarFila('metas', { nombre: d.nombre.trim(), fecha: d.fecha || null, hucha_id: d.hucha_id || null });
    toast('Meta creada: cuélgale tareas y hábitos al crearlos');
    vistaDia(q);
  }));
  raiz.addEventListener('click', seguro(async e => {
    const meta = e.target.closest('[data-borrar-meta]')?.dataset.borrarMeta;
    if (meta) {
      if (!confirm('¿Quitar esta meta? Sus tareas, hábitos y hucha se quedan.')) return;
      await store.borrarFila('metas', meta);
      return vistaDia(q);
    }
    const id = e.target.closest('[data-borrar-habito]')?.dataset.borrarHabito;
    if (!id || !confirm('¿Borrar este hábito y todo su historial?')) return;
    await store.borrarFila('habitos', id);
    vistaDia(q);
  }));
}
