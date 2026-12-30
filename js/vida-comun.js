// Piezas del panel de vida compartidas por Hoy, Dinero, Día y Salud: pintar, gráficos, tareas y hábitos.
import * as store from './store.js';
import { esc, cap, toast, aFecha, hoy, sumarDias, fechaCorta, diaSemana, numero } from './util.js';
import { racha, recurrentesPendientes, REPETIR, siguienteTarea } from './calculos.js';

const $app = document.getElementById('app');

// Pinta la vista y devuelve su raíz: los eventos van en la raíz, que se descarta al volver a pintar.
export function pintar(html) {
  $app.innerHTML = `<div class="vida">${html}</div>`;
  return $app.firstElementChild;
}

// Manejador que muestra el error en un aviso en vez de perderlo en la consola.
export const seguro = fn => async e => {
  try { await fn(e); } catch (err) { console.error(err); toast(`No se ha podido guardar: ${err.message}`); }
};

// Apunta los gastos e ingresos fijos que han tocado desde la última vez y devuelve la lista de fijos.
// Sin red, o sin la tabla creada aún (supabase/schema.sql), no molesta: lo intenta la próxima vez.
export async function aplicarFijos() {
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

export const sum = (xs, k) => xs.reduce((s, x) => s + (Number(x[k]) || 0), 0);
export const plural = (n, uno, varios) => `${numero(n)} ${n === 1 ? uno : varios}`;

export const navFecha = (ruta, d) => `
  <div class="semana__nav">
    <a class="btn btn--secondary btn--icono" href="#/${ruta}?d=${sumarDias(d, -1)}" aria-label="Día anterior">‹</a>
    <span class="semana__rango">${d === hoy() ? 'Hoy' : cap(diaSemana(d))}, ${fechaCorta(d)}</span>
    <a class="btn btn--secondary btn--icono" href="#/${ruta}?d=${sumarDias(d, 1)}" aria-label="Día siguiente">›</a>
    ${d !== hoy() ? `<a class="link-more" href="#/${ruta}">Hoy</a>` : ''}
  </div>`;

/* ---------- gráficos (HTML y CSS: el texto se lee a su tamaño en cualquier pantalla) ---------- */

// Redondea hacia arriba a un número limpio (y con mitad limpia) para el tope del eje.
export function techo(v) {
  if (v <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(x => x >= v);
}

// series: [{ nombre, clase, valores }]. porSigno: color verde/rojo según el signo (ahorro neto).
// meta: { valor, nombre } línea de objetivo. fmt: formatea un valor para ejes y avisos.
export function grafico({ titulo, etiquetas, series, fmt, porSigno = false, meta = null, detalle = etiquetas }) {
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
export const reparto = (filas, fmt) => {
  const max = Math.max(...filas.map(f => f.valor), 1);
  return `<ul class="reparto">${filas.map(f => `
    <li><span class="reparto__nombre">${esc(cap(f.nombre))}</span>
      <span class="reparto__pista"><span class="reparto__barra" style="width:${(f.valor / max) * 100}%"></span></span>
      <span class="reparto__valor">${fmt(f.valor)}</span></li>`).join('')}</ul>`;
};

export const progreso = (valor, objetivo, clase = '') => `
  <span class="progreso ${clase}" role="progressbar" aria-valuemin="0" aria-valuemax="${objetivo}" aria-valuenow="${Math.round(valor)}">
    <span style="width:${Math.min(100, objetivo ? (valor / objetivo) * 100 : 0)}%"></span></span>`;

// Línea para lo que cambia poco a poco (peso, kilos de un ejercicio): eje desde el mínimo, no desde 0,
// y fechas a escala. media: otra línea más suave (la tendencia). meta: una línea horizontal de objetivo.
export function linea({ titulo, puntos, fmt, media = null, meta = null }) {
  const vs = puntos.map(p => p.valor);
  const todos = [...vs, ...(meta ? [meta.valor] : [])];
  const min = Math.min(...todos), max = Math.max(...todos), alto = max - min || 1;
  const t0 = aFecha(puntos[0].fecha).getTime(), ancho = aFecha(puntos.at(-1).fecha).getTime() - t0 || 1;
  const y = v => (38 - ((v - min) / alto) * 36).toFixed(2);
  const trazo = ps => ps.map(p => `${(((aFecha(p.fecha).getTime() - t0) / ancho) * 100).toFixed(2)},${y(p.valor)}`).join(' ');
  const xy = trazo(puntos);
  const dif = vs.at(-1) - vs[0];
  return `
  <figure class="graf linea">
    <figcaption class="graf__head"><h3>${titulo}</h3>
      <span class="bloque__dato">${dif === 0 ? 'Igual' : `${dif > 0 ? '+' : '−'}${fmt(Math.abs(dif))}`} desde el ${fechaCorta(puntos[0].fecha)}</span></figcaption>
    <div class="linea__plot">
      <span class="linea__y">${fmt(max)}</span><span class="linea__y linea__y--abajo">${fmt(min)}</span>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="${esc(`${titulo}: de ${fmt(vs[0])} a ${fmt(vs.at(-1))}`)}">
        ${meta ? `<line class="linea__meta" x1="0" x2="100" y1="${y(meta.valor)}" y2="${y(meta.valor)}"></line>` : ''}
        <polyline class="${media ? 'linea__dia' : ''}" points="${xy}"></polyline>
        ${media ? `<polyline class="linea__media" points="${trazo(media)}"></polyline>` : ''}</svg>
      ${meta ? `<span class="linea__etiqueta" style="top:${(Number(y(meta.valor)) / 40) * 100}%">${esc(meta.nombre)}</span>` : ''}
    </div>
    <div class="graf__x" aria-hidden="true"><span>${fechaCorta(puntos[0].fecha)}</span><span>${fechaCorta(puntos.at(-1).fecha)}</span></div>
    <details class="graf__tabla">
      <summary>Ver como tabla</summary>
      <table><tbody>${puntos.map(p => `<tr><th scope="row">${fechaCorta(p.fecha)}</th><td>${fmt(p.valor)}</td></tr>`).join('')}</tbody></table>
    </details>
  </figure>`;
}

/* ---------- tareas y hábitos (compartido por Hoy y Día) ---------- */

export const ordenTareas = (a, b) => Number(a.hecha) - Number(b.hecha) || (a.hora || '99').localeCompare(b.hora || '99') || a.creado.localeCompare(b.creado);

export const filaTarea = (t, { mover } = {}) => `
  <li class="tarea ${t.hecha ? 'tarea--hecha' : ''}">
    <label><input type="checkbox" data-tarea="${esc(t.id)}" ${t.hecha ? 'checked' : ''}>
      ${t.hora ? `<span class="tarea__hora">${esc(t.hora)}</span>` : ''}<span class="tarea__titulo">${esc(t.titulo)}</span>${t.repetir ? `<small class="tarea__repite" title="${REPETIR[t.repetir]}">↻</small>` : ''}</label>
    ${mover ? `<button type="button" class="btn-texto" data-mover="${esc(t.id)}">${mover}</button>` : ''}
    <button type="button" class="icono-btn estrella" data-estrella="${esc(t.id)}" aria-pressed="${t.importante}" aria-label="Importante">★</button>
    <button type="button" class="icono-btn" data-borrar-tarea="${esc(t.id)}" aria-label="Borrar ${esc(t.titulo)}">×</button>
  </li>`;

// metas: si las hay, se puede colgar la tarea de una. Repetir solo con fecha (la bandeja no tiene día).
export const formTarea = (fecha, conHora = true, metas = []) => `
  <form class="alta alta--tarea" data-alta-tarea="${fecha ?? ''}">
    <input name="titulo" required placeholder="${fecha ? 'Nueva tarea' : 'Apunta algo para más adelante'}" aria-label="Nueva tarea" autocomplete="off">
    ${conHora ? '<input name="hora" type="time" aria-label="Hora (opcional)">' : ''}
    ${fecha ? `<select name="repetir" aria-label="Repetir"><option value="">No se repite</option>${Object.entries(REPETIR).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>` : ''}
    ${metas.length ? `<select name="meta_id" aria-label="Meta"><option value="">Sin meta</option>${metas.map(m => `<option value="${esc(m.id)}">${esc(m.nombre)}</option>`).join('')}</select>` : ''}
    <button class="btn btn--primary" type="submit">Añadir</button>
  </form>`;

export const chipHabito = (h, fecha) => {
  const hecho = (h.hechos ?? []).includes(fecha);
  const r = racha(h, hoy());
  return `
  <button type="button" class="habito-chip" data-habito="${esc(h.id)}" aria-pressed="${hecho}">
    <span class="habito-chip__check" aria-hidden="true"></span>
    <span>${esc(h.nombre)}</span>${r > 1 ? `<small>${r} días</small>` : ''}
  </button>`;
};

// Eventos de tareas y hábitos dentro de `raiz`. Tras cada cambio se vuelve a pintar con `repintar`.
export function enlazarDia(raiz, { tareas, habitos, fecha, repintar }) {
  const tarea = id => tareas.find(t => t.id === id);
  raiz.addEventListener('change', seguro(async e => {
    const id = e.target.dataset.tarea;
    if (!id) return;
    await store.guardarFila('tareas', { ...tarea(id), hecha: e.target.checked });
    tarea(id).hecha = e.target.checked;
    e.target.closest('li').classList.toggle('tarea--hecha', e.target.checked);
    const otra = e.target.checked && siguienteTarea(tarea(id), tareas);
    if (otra) {
      tareas.push(await store.guardarFila('tareas', otra));
      toast(`La siguiente, el ${fechaCorta(otra.fecha)}`);
    }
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
    const { titulo, hora = '', repetir, meta_id } = Object.fromEntries(new FormData(f));
    if (!titulo.trim()) return;
    // Las columnas nuevas solo van si se usan: así funciona aunque no se haya ejecutado aún supabase/schema.sql.
    await store.guardarFila('tareas', { titulo: titulo.trim(), hora, fecha: f.dataset.altaTarea || null, ...(repetir && { repetir }), ...(meta_id && { meta_id }) });
    await repintar();
    // Para apuntar varias seguidas: el cursor vuelve al mismo cuadro.
    $app.querySelector(`[data-alta-tarea="${f.dataset.altaTarea}"] input`)?.focus();
  }));
}
