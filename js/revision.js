// Revisión semanal (#/revision?d=AAAA-MM-DD, el lunes): dinero, hábitos, pasos, peso, entreno, tareas y cocina
// de una semana, comparado con la anterior, y un comentario de Jarvis si se lo pides.
import * as store from './store.js';
import { esc, cap, hoy, sumarDias, lunesDe, fechaCorta, fechaValida, euros, numero, formatear } from './util.js';
import { resumenSemana } from './calculos.js';
import { pintar, seguro } from './vida-comun.js';

export async function vistaRevision(q) {
  const h = hoy();
  const lunes = lunesDe(fechaValida(q.get('d')) ? q.get('d') : h);
  const [movs, habitos, dias, entrenos, tareas, comidas, perfil] = await Promise.all([
    store.filas('movimientos', 'fecha'), store.filas('habitos'), store.filas('dias', 'fecha'), store.filas('entrenos'),
    store.filas('tareas'), store.comidas(sumarDias(lunes, -7), sumarDias(lunes, 6)), store.getPerfil(),
  ]);
  const r = resumenSemana({ movs, habitos, dias, entrenos, tareas, comidas, perfil }, lunes, h);
  const dif = r.gastos - r.gastos_semana_anterior;
  const tile = (titulo, valor, detalle = '') => `<div class="cifra-tile"><span>${titulo}</span><strong>${valor}</strong>${detalle ? `<small>${detalle}</small>` : ''}</div>`;

  const raiz = pintar(`
    <section class="page-head wrap">
      <h1>Revisión de la semana</h1>
      <div class="semana__nav">
        <a class="btn btn--secondary btn--icono" href="#/revision?d=${sumarDias(lunes, -7)}" aria-label="Semana anterior">‹</a>
        <span class="semana__rango">${fechaCorta(lunes)} – ${fechaCorta(sumarDias(lunes, 6))}</span>
        <a class="btn btn--secondary btn--icono" href="#/revision?d=${sumarDias(lunes, 7)}" aria-label="Semana siguiente">›</a>
        ${lunes !== lunesDe(h) ? '<a class="link-more" href="#/revision">Esta semana</a>' : ''}
      </div>
    </section>

    <section class="cifras wrap">
      ${tile('Gastos', euros(r.gastos), r.gastos_semana_anterior ? `${dif > 0 ? '+' : dif < 0 ? '−' : ''}${euros(Math.abs(dif))} que la anterior` : '')}
      ${tile('Hábitos', r.habitos == null ? '—' : `${r.habitos} %`, 'de los que tocaban')}
      ${tile('Pasos', r.pasos_media == null ? '—' : numero(r.pasos_media), r.pasos_media == null ? '' : `de media; ${r.dias_objetivo_pasos} ${r.dias_objetivo_pasos === 1 ? 'día' : 'días'} con objetivo`)}
      ${tile('Peso', r.peso ? `${numero(r.peso.hasta)} kg` : '—', r.peso && r.peso.hasta !== r.peso.desde ? `${r.peso.hasta > r.peso.desde ? '+' : '−'}${numero(Math.round(Math.abs(r.peso.hasta - r.peso.desde) * 10) / 10)} kg en la semana` : '')}
      ${tile('Entreno', numero(r.dias_entreno), r.dias_entreno === 1 ? 'día' : 'días')}
      ${tile('Tareas', `${r.tareas.hechas}/${r.tareas.total}`, 'hechas')}
      ${tile('Cocina', numero(r.cocinadas), r.cocinadas === 1 ? 'comida cocinada' : 'comidas cocinadas')}
    </section>

    <section class="wrap salud-grid">
      <div class="bloque">
        <h2>En qué se fue el dinero</h2>
        ${r.categorias.length ? `<ul class="fijos">${r.categorias.map(c => `
          <li class="mov"><span class="mov__texto"><strong>${esc(cap(c.categoria))}</strong></span><span class="mov__importe">${euros(c.total)}</span></li>`).join('')}</ul>`
          : '<p class="bloque__vacio">Sin gastos esta semana.</p>'}
        <a class="link-more" href="#/dinero">Ver Dinero</a>
      </div>
      <div class="bloque">
        <h2>Lo que opina Jarvis</h2>
        <div id="opinion"><p class="bloque__sub">Un comentario corto sobre tu semana: qué ha ido bien y qué mejorar.</p></div>
        <button class="btn btn--secondary" type="button" id="pedirOpinion">Pedírselo</button>
      </div>
    </section>`);

  raiz.querySelector('#pedirOpinion').addEventListener('click', seguro(async e => {
    e.target.disabled = true;
    e.target.textContent = 'Pensando…';
    try {
      const { respuesta } = await store.ia({
        tarea: 'jarvis', historial: [],
        mensaje: 'Hazme una revisión breve de esta semana: qué ha ido bien, qué mejorar y un consejo concreto para la próxima. Sin acciones.',
        contexto: { hoy: h, semana: { desde: lunes, hasta: sumarDias(lunes, 6), ...r }, nombre: perfil.nombre || null },
      });
      raiz.querySelector('#opinion').innerHTML = `<div class="opinion">${formatear(respuesta)}</div>`;
      e.target.remove();
    } finally {
      if (e.target.isConnected) { e.target.disabled = false; e.target.textContent = 'Pedírselo'; }
    }
  }));
}
