// Búsqueda global (Ctrl/⌘ + K, o el botón de la lupa): recetas, tareas, hábitos, movimientos, metas y páginas.
// Los datos se leen al abrir (de la copia local si no hay red) y se filtran mientras escribes.
import * as store from './store.js';
import { esc, cap, normalizarTexto, fechaCorta, euros } from './util.js';
import { mesDe } from './calculos.js';

const PAGINAS = [
  ['Hoy', '#/'], ['Dinero', '#/dinero'], ['Movimientos', '#/dinero?v=movimientos'], ['Cuentas y huchas', '#/dinero?v=cuentas'],
  ['Importar extracto', '#/dinero?v=importar'], ['Día', '#/dia'], ['Metas', '#/dia'], ['Salud', '#/salud'], ['Revisión de la semana', '#/revision'],
  ['Cocina', '#/cocina'], ['Recetas', '#/explorar'], ['Semana de comidas', '#/semana'], ['Lista de la compra', '#/lista'],
  ['Añadir receta', '#/nueva'], ['Jarvis', '#/jarvis'],
];

let dialogo, datos = null;

function crear() {
  dialogo = document.createElement('dialog');
  dialogo.className = 'buscador';
  dialogo.setAttribute('aria-label', 'Buscar en Órbita');
  dialogo.innerHTML = `
    <input type="search" class="search" placeholder="Busca recetas, tareas, gastos, hábitos o páginas…" aria-label="Buscar en Órbita" autocomplete="off">
    <ul class="buscador__res" role="listbox"></ul>
    <p class="buscador__ayuda">↑ ↓ para moverte, Intro para abrir, Esc para cerrar.</p>`;
  document.body.append(dialogo);
  const campo = dialogo.querySelector('input'), $res = dialogo.querySelector('ul');
  let sel = 0;
  const pintar = () => {
    const res = buscar(campo.value);
    sel = Math.min(sel, Math.max(0, res.length - 1));
    $res.innerHTML = res.length ? res.map((r, i) => `
      <li role="option" aria-selected="${i === sel}"><a href="${esc(r.href)}"><span class="buscador__tipo">${r.tipo}</span>
        <strong>${esc(r.titulo)}</strong>${r.detalle ? `<small>${esc(r.detalle)}</small>` : ''}</a></li>`).join('')
      : `<li class="buscador__vacio">${datos ? 'Nada coincide.' : 'Cargando…'}</li>`;
  };
  campo.addEventListener('input', () => { sel = 0; pintar(); });
  campo.addEventListener('keydown', e => {
    const n = $res.querySelectorAll('a').length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % Math.max(n, 1);
      pintar();
    } else if (e.key === 'Enter') {
      const a = $res.querySelectorAll('a')[sel];
      if (a) { e.preventDefault(); location.hash = a.getAttribute('href'); dialogo.close(); }
    }
  });
  $res.addEventListener('click', e => { if (e.target.closest('a')) dialogo.close(); });
  // Clic fuera del cuadro (en el fondo del diálogo): cerrar.
  dialogo.addEventListener('click', e => { if (e.target === dialogo) dialogo.close(); });
  dialogo.pintar = pintar;
}

function buscar(texto) {
  const t = normalizarTexto(texto.trim());
  const coincide = (...campos) => normalizarTexto(campos.filter(Boolean).join(' ')).includes(t);
  const paginas = PAGINAS.filter(([n]) => !t || coincide(n)).map(([titulo, href]) => ({ tipo: 'Página', titulo, href }));
  if (!t) return paginas;
  if (!datos) return paginas;
  const { recetas, tareas, habitos, movs, metas } = datos;
  return [
    ...paginas,
    ...recetas.filter(r => coincide(r.titulo, ...(r.ingredientes ?? []), ...(r.etiquetas ?? []), r.autor_video))
      .map(r => ({ tipo: 'Receta', titulo: r.titulo, detalle: cap(r.momento ?? ''), href: `#/receta/${r.id}` })),
    ...tareas.filter(x => coincide(x.titulo))
      .map(x => ({ tipo: 'Tarea', titulo: x.titulo, detalle: x.hecha ? 'Hecha' : x.fecha ? fechaCorta(x.fecha) : 'Bandeja', href: x.fecha ? `#/dia?d=${x.fecha}` : '#/dia' })),
    ...habitos.filter(x => coincide(x.nombre)).map(x => ({ tipo: 'Hábito', titulo: x.nombre, href: '#/dia' })),
    ...metas.filter(x => coincide(x.nombre)).map(x => ({ tipo: 'Meta', titulo: x.nombre, href: '#/dia' })),
    ...movs.filter(m => coincide(m.concepto, m.categoria)).sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map(m => ({ tipo: m.tipo === 'gasto' ? 'Gasto' : 'Ingreso', titulo: m.concepto || cap(m.categoria),
        detalle: `${euros(m.importe)} · ${fechaCorta(m.fecha)}`, href: `#/dinero?m=${mesDe(m.fecha)}&v=movimientos` })),
  ].slice(0, 40);
}

export async function abrir() {
  if (!(await store.user())) return;
  if (!dialogo) crear();
  dialogo.querySelector('input').value = '';
  dialogo.showModal();
  dialogo.pintar();
  // Cada vez que se abre: así ve lo último que has apuntado.
  const [recetas, tareas, habitos, movs, metas] = await Promise.all([
    store.list(), store.filas('tareas'), store.filas('habitos'), store.filas('movimientos', 'fecha'), store.filas('metas').catch(() => []),
  ]).catch(() => [[], [], [], [], []]);
  datos = { recetas, tareas, habitos, movs, metas };
  if (dialogo.open) dialogo.pintar();
}

document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); abrir(); }
});
