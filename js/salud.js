// Salud (#/salud): pasos, sueño, peso, comidas, entreno y rutina de gimnasio.
import * as store from './store.js';
import { MOMENTOS } from './store.js';
import { esc, cap, toast, momentoAhora, aFecha, hoy, sumarDias, fechaCorta, fechaValida, numero } from './util.js';
import { necesidades, OBJETIVOS, serieDePeso, mediaMovil, marcasEjercicio, esRecord } from './calculos.js';
import { pintar, seguro, sum, plural, navFecha, grafico, progreso, linea } from './vida-comun.js';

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
  // Progreso del entreno: ejercicios con kilos, el más reciente primero.
  const conKilos = [...new Set(entrenos.filter(e => Number(e.kg) > 0).sort((a, b) => b.fecha.localeCompare(a.fecha)).map(e => e.ejercicio.trim()))];
  const graficoEjercicio = nombre => {
    const m = marcasEjercicio(entrenos, nombre);
    if (m.length < 2) return `<p class="bloque__vacio">Apunta ${esc(nombre)} con kilos otro día más para ver tu progreso.</p>`;
    const rec = m.reduce((a, b) => (b.valor > a.valor ? b : a));
    return `${linea({ titulo: `${esc(nombre)}: kilos máximos`, puntos: m, fmt: v => `${numero(v)} kg` })}
      <p class="bloque__sub">Récord: ${numero(rec.valor)} kg, el ${fechaCorta(rec.fecha)}.</p>`;
  };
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
        <label class="field"><span>Peso objetivo <small>kg, opcional</small></span><input name="peso_objetivo" type="number" min="30" max="300" step="0.1" inputmode="decimal" value="${p.peso_objetivo ?? ''}"></label>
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
        media: mediaMovil(pesos.map(x => ({ fecha: x.fecha, valor: x.peso }))),
        meta: p.peso_objetivo ? { valor: Number(p.peso_objetivo), nombre: 'Objetivo' } : null,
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
        ${conKilos.length ? `<div class="bloque">
          <h3>Tu progreso</h3>
          <select id="ejProgreso" aria-label="Ejercicio">${conKilos.map(x => `<option>${esc(x)}</option>`).join('')}</select>
          <div id="grafEjercicio">${graficoEjercicio(conKilos[0])}</div>
        </div>` : ''}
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
    if (v('peso_objetivo') !== (p.peso_objetivo == null ? null : +p.peso_objetivo)) await store.savePerfil({ peso_objetivo: v('peso_objetivo') });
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
    const record = d.kg !== '' && esRecord(entrenos, x.nombre, +d.kg);
    await store.guardarFila('entrenos', { fecha, ejercicio: x.nombre, series: +d.series || null, reps: +d.reps || null, kg: d.kg === '' ? null : +d.kg });
    toast(record ? `¡Nuevo récord en ${x.nombre}: ${numero(+d.kg)} kg!` : `${x.nombre}: apuntado`);
    repintar();
  })));
  raiz.querySelector('#ejProgreso')?.addEventListener('change', e => {
    raiz.querySelector('#grafEjercicio').innerHTML = graficoEjercicio(e.target.value);
  });
  raiz.querySelector('#fEntreno').addEventListener('submit', seguro(async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const v = k => (d[k] === '' ? null : +d[k]);
    const record = v('kg') != null && esRecord(entrenos, d.ejercicio, v('kg'));
    await store.guardarFila('entrenos', { fecha, ejercicio: d.ejercicio.trim(), series: v('series'), reps: v('reps'), kg: v('kg'), minutos: v('minutos') });
    toast(record ? `¡Nuevo récord en ${d.ejercicio.trim()}: ${numero(v('kg'))} kg!` : 'Ejercicio apuntado');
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
