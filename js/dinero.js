// Dinero (#/dinero): cuentas, saldo, movimientos, fijos, huchas, presupuestos e importar extractos.
import * as store from './store.js';
import { esc, cap, toast, aFecha, hoy, fechaCorta, fechaValida, nombreMes, euros, normalizarTexto } from './util.js';
import { mesDe, sumarMeses, resumenMeses, gastosPorCategoria, ultimoAlCrear, gastosHormiga, subidas, proximoMes, deCuenta, saldo, marcarRepetidos, categoriasRecordadas, clave, TRANSFERENCIA, esTransferencia, otraMitad, ritmoHucha } from './calculos.js';
import { pintar, seguro, aplicarFijos, sum, plural, grafico, reparto, progreso } from './vida-comun.js';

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
  // Pestañas de Dinero, como el submenú de Cocina. Mes, cuenta y seccion viajan en la URL.
  const SECCIONES = { resumen: 'Resumen', movimientos: 'Movimientos', cuentas: 'Cuentas y huchas', importar: 'Importar' };
  const seccion = SECCIONES[q.get('v')] ? q.get('v') : 'resumen';
  const ruta = (m, c = cuenta?.id, v = seccion) => `#/dinero?m=${m}${c ? `&c=${c}` : ''}${v !== 'resumen' ? `&v=${v}` : ''}`;
  const presupuestos = perfil.presupuestos ?? {};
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

  // Una fila de movimiento; conFecha: en la búsqueda, que mezcla meses, se ve el día y el mes.
  const filaMov = (m, conFecha) => `
        <li class="mov">
          <span class="mov__fecha">${aFecha(m.fecha).getDate()}</span>
          <span class="mov__texto"><strong>${esc(m.concepto || cap(m.categoria))}</strong>${conFecha ? `<small>${fechaCorta(m.fecha)} de ${aFecha(m.fecha).getFullYear()}</small>` : ''}
            <input class="revision__cat mov__cat" data-cat-mov="${esc(m.id)}" list="categorias" value="${esc(m.categoria)}" aria-label="Categoría de ${esc(m.concepto || m.categoria)}"></span>
          <span class="mov__importe ${esTransferencia(m) ? '' : m.tipo === 'ingreso' ? 'cifra--pos' : ''}">${esTransferencia(m) ? '⇄ ' : ''}${m.tipo === 'ingreso' ? '+' : '−'}${euros(m.importe)}</span>
          <button type="button" class="icono-btn" data-borrar-mov="${esc(m.id)}" aria-label="Borrar ${esc(m.concepto || m.categoria)}">×</button>
        </li>`;
  const listaMov = (xs, conFecha) => (xs.length ? `<ul>${xs.map(m => filaMov(m, conFecha)).join('')}</ul>`
    : `<p class="bloque__vacio">${conFecha ? 'Nada coincide con la búsqueda.' : 'Nada apuntado este mes. También puedes decírselo a Jarvis: «he gastado 30 € en el súper».'}</p>`);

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

    <nav class="subnav" aria-label="Secciones de dinero"><div class="subnav__inner wrap">
      ${Object.entries(SECCIONES).map(([v, t]) => `<a href="${ruta(mes, cuenta?.id, v)}" ${v === seccion ? 'aria-current="page"' : ''}>${t}</a>`).join('')}
    </div></nav>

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

    <datalist id="categorias">${usadas.map(c => `<option value="${esc(c)}">`).join('')}</datalist>

    ${seccion === 'resumen' ? `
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

      <form class="bloque" id="fPresCat">
        <h2>Por categoría</h2>
        <p class="bloque__sub">Un tope para lo que más se te va: ocio, restaurantes, ropa…</p>
        ${Object.keys(presupuestos).length ? `<ul class="huchas">${Object.entries(presupuestos).map(([c, tope]) => {
          const gastado = cats.find(x => x.categoria === c)?.total ?? 0;
          return `<li>
            <div class="huchas__fila"><strong>${esc(cap(c))}</strong><span>${euros(gastado, false)} de ${euros(tope, false)}</span>
              <button type="button" class="icono-btn" data-borrar-pres="${esc(c)}" aria-label="Quitar el presupuesto de ${esc(c)}">×</button></div>
            ${progreso(gastado, tope, gastado > tope ? 'progreso--neg' : '')}
          </li>`;
        }).join('')}</ul>` : ''}
        <div class="alta">
          <input name="categoria" list="categorias" required placeholder="ocio" autocapitalize="none" autocomplete="off" aria-label="Categoría">
          <input name="tope" type="number" min="1" step="1" inputmode="numeric" required placeholder="150" aria-label="Tope al mes en euros">
          <button class="btn btn--secondary" type="submit">Guardar</button>
        </div>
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
    </section>` : ''}

    ${seccion === 'movimientos' ? `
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
        <button class="btn btn--primary" type="submit">Guardar</button>
      </form>
    </section>

    <section class="wrap movimientos">
      <div class="seccion-head"><h2>Movimientos de ${nombre}</h2></div>
      <input type="search" id="buscarMov" placeholder="Buscar en todos los meses: concepto, categoría o importe" aria-label="Buscar movimientos" autocomplete="off">
      <div id="listaMov">${listaMov(delMes, false)}</div>
    </section>` : ''}

    ${seccion === 'cuentas' ? `
    <section class="wrap salud-grid">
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
    </section>` : ''}

    ${seccion === 'importar' ? `
    <section class="wrap salud-grid">
      <form class="bloque" id="fExtracto">
        <h2>Importar extracto</h2>
        <p class="bloque__sub">El CSV, Excel o PDF que te bajas del banco. La IA saca los movimientos y les pone categoría;
          lo que ya estaba apuntado no se repite y las categorías que corrijas se recuerdan.</p>
        ${elegirCuenta()}
        <input name="archivo" type="file" required accept=".csv,.txt,.xlsx,.xls,.pdf,text/csv,application/pdf" aria-label="Extracto del banco">
        <button class="btn btn--secondary" type="submit">Leer extracto</button>
        <div id="revision"></div>
      </form>
    </section>` : ''}`);

  raiz.querySelector('#fRecorte')?.addEventListener('change', e => {
    const total = [...e.currentTarget.querySelectorAll('[name=r]:checked')].reduce((t, c) => t + recortables[c.value].anual, 0);
    raiz.querySelector('#ahorroRecorte').innerHTML = total
      ? `Ahorrarías <strong class="cifra--pos">${euros(total, false)}</strong> al año (${euros(total / 12)} al mes).`
      : 'Marca algo para ver cuánto ahorrarías.';
  });
  const fMov = raiz.querySelector('#fMov');
  fMov?.addEventListener('change', e => {
    if (e.target.name === 'tipo') fMov.categoria.placeholder = e.target.value === 'gasto' ? 'súper' : 'nómina';
  });
  fMov?.addEventListener('submit', seguro(async e => {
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
  raiz.querySelector('#fPresupuesto')?.addEventListener('submit', seguro(async e => {
    e.preventDefault();
    await store.savePerfil({ presupuesto: +e.target.presupuesto.value || null });
    toast('Presupuesto guardado');
    vistaDinero(q);
  }));
  raiz.querySelector('#fFijo')?.addEventListener('submit', seguro(async e => {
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
  raiz.querySelector('#fCuenta')?.addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const importe = Math.round(+d.saldo * 100) / 100;
    // Ajustar = el saldo de hoy pasa a ser la nueva base; lo de antes de hoy ya está dentro.
    const c = await store.guardarFila('cuentas', cuenta ? { ...cuenta, saldo_inicial: importe, desde: h } : { nombre: d.nombre.trim(), saldo_inicial: importe, desde: h });
    toast(cuenta ? 'Saldo ajustado' : 'Cuenta creada');
    if (cuenta) vistaDinero(q); else location.hash = ruta(mes, c.id);
  }));
  const fExtracto = raiz.querySelector('#fExtracto');
  if (fExtracto) extracto(fExtracto, { todos, cuentas, usadas, alGuardar: () => vistaDinero(q) });
  raiz.querySelector('#fPresCat')?.addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const categoria = d.categoria.trim().toLowerCase();
    await store.savePerfil({ presupuestos: { ...presupuestos, [categoria]: Math.round(+d.tope) } });
    toast(`Tope de ${euros(+d.tope, false)} al mes para ${categoria}`);
    vistaDinero(q);
  }));
  // Buscar: en todos los meses de la ventana (cuenta) actual. Sin texto, vuelve la lista del mes.
  raiz.querySelector('#buscarMov')?.addEventListener('input', e => {
    const t = normalizarTexto(e.target.value.trim());
    const importe = Number(t.replace(',', '.'));
    const hallados = movs.filter(m => normalizarTexto(`${m.concepto} ${m.categoria}`).includes(t) || (importe && Math.abs(+m.importe - importe) < 0.005))
      .sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 200);
    raiz.querySelector('#listaMov').innerHTML = t ? listaMov(hallados, true) : listaMov(delMes, false);
  });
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
  raiz.querySelector('#fHucha')?.addEventListener('submit', seguro(async e => {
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
    const pres = e.target.closest('[data-borrar-pres]')?.dataset.borrarPres;
    if (pres) {
      const { [pres]: _, ...resto } = presupuestos;
      await store.savePerfil({ presupuestos: resto });
      return vistaDinero(q);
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
