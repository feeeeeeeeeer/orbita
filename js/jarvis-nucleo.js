// Núcleo de Jarvis, el mismo en la web (js/jarvis.js) y en el bot de Telegram (api/telegram.js):
// qué sabe de ti (armarContexto) y cómo aplica lo que propone la IA (ejecutarAcciones).
// Sin DOM ni red: cada lado pasa sus datos y su forma de guardar (`db`).
import { sumarDias, lunesDe, diaSemana, euros, numero } from './util.js';
import { mesDe, resumenMeses, gastosPorCategoria, tocaHabito, racha, necesidades, limpiarAccion, saldo, siguienteTarea } from './calculos.js';

// El recetario es lo que más pesa del contexto: solo va si se habla de comer (o del menú). Así cada
// mensaje gasta menos de la cuota gratuita de la IA, que también cuenta palabras por minuto.
const DE_COMIDA = /com[eií]|cen[ao]|desayun|merend|receta|men[uú]|plato|cocin|hambre|kcal|calor[ií]|dieta|planific/i;

// datos: las filas del usuario. h: 'AAAA-MM-DD' de hoy; hora: 'HH:MM'; charla: lo último que se ha dicho.
export function armarContexto({ tareas, habitos, movs, dias, ingestas, entrenos, perfil, recetas, comidas, cuentas = [], huchas = [] }, { h, hora, charla = '' }) {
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
    hoy: h, dia_semana: diaSemana(h), hora, nombre: perfil.nombre || null,
    tareas: tareas.filter(t => t.fecha === h || (!t.hecha && (!t.fecha || t.fecha <= sumarDias(h, 14)))).slice(0, 80)
      .map(({ id, titulo, fecha, hora: hh, hecha, importante }) => ({ id, titulo, fecha, hora: hh, hecha, importante })),
    habitos: habitos.map(x => ({ id: x.id, nombre: x.nombre, momento: x.momento, toca_hoy: tocaHabito(x, h), hecho_hoy: !!x.hechos?.includes(h), racha: racha(x, h) })),
    dinero: {
      ...meses.at(-1), presupuesto: perfil.presupuesto ?? null,
      gastos_por_categoria: gastosPorCategoria(movs, mes),
      meses_anteriores: meses.slice(0, -1),
      categorias_usadas: [...new Set(movs.map(m => m.categoria))],
      // La primera es la principal: lo que se apunta sin cuenta va ahí.
      cuentas: cuentas.map((c, i) => ({ id: c.id, nombre: c.nombre, saldo: saldo(c, movs, cuentas), principal: i === 0 })),
      huchas: huchas.map(({ nombre, objetivo, apartado, fecha }) => ({ nombre, objetivo: +objetivo, apartado: +apartado, fecha })),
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

// Resumen de buenos días (Telegram, cada mañana): lo de hoy en unas líneas. Vacío si no hay nada.
export function buenosDias({ tareas, habitos, dias, perfil = {}, recetas, comidas }, h) {
  const fuera = [];
  const hoyT = tareas.filter(t => t.fecha === h && !t.hecha)
    .sort((a, b) => Number(b.importante) - Number(a.importante) || (a.hora || '99').localeCompare(b.hora || '99'));
  if (hoyT.length) fuera.push(`Hoy: ${hoyT.slice(0, 6).map(t => `${t.importante ? '★ ' : ''}${t.hora ? `${t.hora} ` : ''}${t.titulo}`).join(' · ')}${hoyT.length > 6 ? ` y ${hoyT.length - 6} más` : ''}.`);
  const atrasadas = tareas.filter(t => t.fecha && t.fecha < h && !t.hecha).length;
  if (atrasadas) fuera.push(`Tienes ${atrasadas} ${atrasadas === 1 ? 'tarea pendiente' : 'tareas pendientes'} de días anteriores.`);
  const tocan = habitos.filter(x => tocaHabito(x, h));
  if (tocan.length) fuera.push(`Hábitos: ${tocan.map(x => x.nombre).join(', ')}.`);
  const titulo = new Map(recetas.map(r => [r.id, r.titulo]));
  const menu = comidas.filter(c => c.fecha === h && titulo.has(c.receta_id)).map(c => `${c.momento}, ${titulo.get(c.receta_id)}`);
  if (menu.length) fuera.push(`Menú: ${menu.join('; ')}.`);
  const ayer = dias.find(d => d.fecha === sumarDias(h, -1));
  if (ayer?.pasos != null) fuera.push(`Ayer caminaste ${numero(ayer.pasos)} pasos (tu objetivo: ${numero(perfil.objetivo_pasos ?? 10000)}).`);
  return fuera;
}

// Ejecuta las acciones válidas y devuelve una frase por cada una (lo hecho o lo que falló).
// db: { guardarFila(tabla, fila), filas(tabla), guardarDia(fecha, cambios), receta(id), addComida(comida) }
export async function ejecutarAcciones(acciones, db, h) {
  const hechos = [];
  let ir = null;
  for (const bruta of acciones ?? []) {
    const a = limpiarAccion(bruta, h);
    if (!a) continue;
    try {
      switch (a.tipo) {
        case 'gasto': case 'ingreso':
          await db.guardarFila('movimientos', { fecha: a.fecha, tipo: a.tipo, importe: a.importe, categoria: a.categoria, concepto: a.concepto, ...(a.cuenta_id && { cuenta_id: a.cuenta_id }) });
          hechos.push(`${a.tipo === 'gasto' ? 'Gasto' : 'Ingreso'} de ${euros(a.importe)} en ${a.categoria}`);
          break;
        case 'tarea':
          await db.guardarFila('tareas', { fecha: a.fecha, titulo: a.titulo, hora: a.hora, importante: a.importante });
          hechos.push(`Tarea «${a.titulo}»${a.fecha !== h ? ` para el ${diaSemana(a.fecha)}` : ''}${a.hora ? ` a las ${a.hora}` : ''}`);
          break;
        case 'completar_tarea': {
          const t = (await db.filas('tareas')).find(x => x.id === a.id);
          if (!t) throw new Error('esa tarea ya no existe');
          await db.guardarFila('tareas', { ...t, hecha: true });
          const otra = siguienteTarea(t, await db.filas('tareas'));
          if (otra) await db.guardarFila('tareas', otra);
          hechos.push(`Hecha: «${t.titulo}»${otra ? `; la siguiente, el ${otra.fecha.split('-').reverse().join('/')}` : ''}`);
          break;
        }
        case 'habito':
          await db.guardarFila('habitos', { nombre: a.nombre, momento: a.momento });
          hechos.push(`Hábito nuevo: «${a.nombre}»`);
          break;
        case 'marcar_habito': {
          const x = (await db.filas('habitos')).find(y => y.id === a.id);
          if (!x) throw new Error('ese hábito ya no existe');
          if (!x.hechos?.includes(a.fecha)) await db.guardarFila('habitos', { ...x, hechos: [...(x.hechos ?? []), a.fecha].sort() });
          hechos.push(`Hábito cumplido: «${x.nombre}»`);
          break;
        }
        case 'pasos':
          await db.guardarDia(a.fecha, { pasos: a.pasos });
          hechos.push(`${numero(a.pasos)} pasos apuntados`);
          break;
        case 'ejercicio':
          await db.guardarFila('entrenos', { fecha: a.fecha, ejercicio: a.ejercicio, series: a.series, reps: a.reps, kg: a.kg, minutos: a.minutos });
          hechos.push(`Entreno: ${a.ejercicio}`);
          break;
        case 'comida':
          await db.guardarFila('ingestas', { fecha: a.fecha, momento: a.momento, texto: a.texto, kcal: a.kcal, proteinas: a.proteinas });
          hechos.push(`Comida: ${a.texto}${a.kcal != null ? ` (${numero(a.kcal)} kcal)` : ''}`);
          break;
        case 'planificar_receta': {
          const r = await db.receta(a.id);
          if (!r) throw new Error('esa receta no existe');
          await db.addComida({ fecha: a.fecha, momento: a.momento, receta_id: a.id, hecha: a.fecha < h });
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
