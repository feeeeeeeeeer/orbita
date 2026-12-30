// Cálculos del panel de vida, sin red ni DOM (así se prueban con node --test).
// Fechas siempre 'AAAA-MM-DD' en hora local; meses 'AAAA-MM'.

import { aFecha, sumarDias, normalizarTexto } from './util.js';

export const mesDe = fecha => fecha.slice(0, 7);
export function sumarMeses(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
// 0 = lunes … 6 = domingo
export const diaSemanaIdx = fecha => (aFecha(fecha).getDay() + 6) % 7;

/* ---------- dinero ---------- */

const redondear = n => Math.round(n * 100) / 100;

// Pasar dinero entre tus cuentas no es ni gasto ni ingreso: cuenta en el saldo, no en los totales.
export const TRANSFERENCIA = 'transferencia';
export const esTransferencia = m => m.categoria === TRANSFERENCIA;

// Los n meses que acaban en `hasta`, del más antiguo al más reciente, con sus totales.
export function resumenMeses(movimientos, hasta, n = 6) {
  const meses = Array.from({ length: n }, (_, i) => sumarMeses(hasta, i - n + 1));
  return meses.map(mes => {
    const del = movimientos.filter(m => mesDe(m.fecha) === mes && !esTransferencia(m));
    const suma = tipo => redondear(del.filter(m => m.tipo === tipo).reduce((s, m) => s + Number(m.importe), 0));
    const ingresos = suma('ingreso'), gastos = suma('gasto');
    return { mes, ingresos, gastos, neto: redondear(ingresos - gastos) };
  });
}

export function gastosPorCategoria(movimientos, mes) {
  const t = new Map();
  for (const m of movimientos) {
    if (m.tipo === 'gasto' && mesDe(m.fecha) === mes && !esTransferencia(m)) t.set(m.categoria, (t.get(m.categoria) ?? 0) + Number(m.importe));
  }
  return [...t].map(([categoria, total]) => ({ categoria, total: redondear(total) })).sort((a, b) => b.total - a.total);
}

// Mismo gasto aunque cambien mayúsculas o tildes («Spotify» = «spotify»).
export const clave = m => normalizarTexto((m.concepto || m.categoria || '').trim());

// Gastos hormiga: pagos pequeños (≤ tope) que se repiten en el mes, sumados y a un año a ese ritmo.
export function gastosHormiga(movimientos, mes, tope = 10) {
  const g = new Map();
  for (const m of movimientos) {
    if (m.tipo !== 'gasto' || mesDe(m.fecha) !== mes || Number(m.importe) > tope || esTransferencia(m)) continue;
    const k = clave(m);
    const x = g.get(k) ?? { concepto: m.concepto || m.categoria, veces: 0, total: 0 };
    x.veces++; x.total += Number(m.importe);
    g.set(k, x);
  }
  return [...g.values()].filter(x => x.veces >= 2)
    .map(x => ({ ...x, total: redondear(x.total), anual: redondear(x.total * 12) }))
    .sort((a, b) => b.total - a.total);
}

// Cobros que han subido: un concepto que aparece una sola vez este mes y una sola vez en alguno
// de los 3 meses anteriores (suscripción, recibo), y ahora cuesta más.
// ponytail: si el banco cambia el texto del concepto cada mes («LUZ 11/26») no se empareja.
export function subidas(movimientos, mes) {
  const porMes = new Map();
  for (const m of movimientos) {
    if (m.tipo !== 'gasto' || esTransferencia(m)) continue;
    const k = `${mesDe(m.fecha)}|${clave(m)}`;
    porMes.set(k, [...(porMes.get(k) ?? []), m]);
  }
  const fuera = [];
  for (const [k, [m, ...otros]] of porMes) {
    if (!k.startsWith(`${mes}|`) || otros.length || !m.concepto) continue;
    for (let i = 1; i <= 3; i++) {
      const antes = porMes.get(`${sumarMeses(mes, -i)}|${clave(m)}`);
      if (!antes) continue;
      if (antes.length === 1 && Number(m.importe) > Number(antes[0].importe)) {
        fuera.push({ concepto: m.concepto, fecha: m.fecha, antes: Number(antes[0].importe), ahora: Number(m.importe), subida: redondear(m.importe - antes[0].importe) });
      }
      break;
    }
  }
  return fuera.sort((a, b) => b.subida - a.subida);
}

// Tu próximo mes: el siguiente cobro de cada fijo (desde mañana) y lo que queda libre.
export function proximoMes(recurrentes, hoy) {
  const cobros = recurrentes.map(r => {
    for (const mes of [mesDe(hoy), sumarMeses(mesDe(hoy), 1)]) {
      const [a, m] = mes.split('-').map(Number);
      const fecha = `${mes}-${String(Math.min(r.dia, new Date(a, m, 0).getDate())).padStart(2, '0')}`;
      if (fecha > hoy) return { ...r, fecha };
    }
  }).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const suma = tipo => redondear(cobros.filter(c => c.tipo === tipo).reduce((s, c) => s + Number(c.importe), 0));
  const entra = suma('ingreso'), sale = suma('gasto');
  return { cobros, entra, sale, libre: redondear(entra - sale) };
}

/* ---------- cuentas, saldo e importación de extractos ---------- */

// Lo apuntado sin cuenta (Jarvis, Telegram, lo de antes de tener cuentas) es de la primera cuenta creada.
export const cuentaDe = (m, cuentas) => m.cuenta_id ?? cuentas[0]?.id ?? null;
export const deCuenta = (filas, cuenta, cuentas) => (cuenta ? filas.filter(f => cuentaDe(f, cuentas) === cuenta) : filas);

// Saldo de una cuenta: el que dijiste a fecha "desde" (incluye lo de ese día) más lo apuntado después.
// ponytail: un gasto con fecha "desde" apuntado después de poner el saldo no cuenta; ajusta el saldo si pasa.
export function saldo(cuenta, movimientos, cuentas) {
  return redondear(movimientos.reduce((s, m) => (cuentaDe(m, cuentas) === cuenta.id && m.fecha > cuenta.desde
    ? s + (m.tipo === 'ingreso' ? 1 : -1) * Number(m.importe) : s), Number(cuenta.saldo_inicial)));
}

const huella = m => `${m.fecha}|${m.tipo}|${Number(m.importe).toFixed(2)}|${clave(m)}`;

// Marca como repetido lo que ya está apuntado en esa cuenta (misma fecha, tipo, importe y concepto).
// Cuenta las veces: dos cafés iguales el mismo día en el extracto y uno ya apuntado → solo uno repetido.
export function marcarRepetidos(nuevos, existentes) {
  const quedan = new Map();
  for (const m of existentes) quedan.set(huella(m), (quedan.get(huella(m)) ?? 0) + 1);
  return nuevos.map(m => {
    const n = quedan.get(huella(m)) ?? 0;
    if (n) quedan.set(huella(m), n - 1);
    return { ...m, repetido: n > 0 };
  });
}

// La categoría que le pusiste la última vez a cada concepto: así lo que corriges se recuerda.
export function categoriasRecordadas(movimientos) {
  const r = new Map();
  for (const m of [...movimientos].sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.creado).localeCompare(String(b.creado)))) {
    if (m.concepto) r.set(clave(m), m.categoria);
  }
  return r;
}

// La otra mitad de una transferencia hecha desde la app: mismo día e importe, tipo contrario, otra cuenta.
export const otraMitad = (m, movimientos, cuentas) => (esTransferencia(m) ? movimientos.find(x => x.id !== m.id && esTransferencia(x)
  && x.fecha === m.fecha && Number(x.importe) === Number(m.importe) && x.tipo !== m.tipo && cuentaDe(x, cuentas) !== cuentaDe(m, cuentas)) : undefined);

// Huchas: cuánto apartar al mes para llegar al objetivo en su fecha (null si no tiene fecha o ya está).
export function ritmoHucha({ objetivo, apartado, fecha }, hoy) {
  const falta = Number(objetivo) - Number(apartado);
  if (!fecha || falta <= 0) return null;
  const [a, m] = fecha.split('-').map(Number), [ah, mh] = hoy.split('-').map(Number);
  const meses = Math.max(1, a * 12 + m - (ah * 12 + mh));
  return { meses, alMes: Math.ceil((falta / meses) * 100) / 100 };
}

// Peso: los registros con peso de los últimos `dias`, del más antiguo al más reciente.
export const serieDePeso = (dias, hoy, n = 180) => dias
  .filter(d => d.peso != null && d.fecha <= hoy && d.fecha > sumarDias(hoy, -n))
  .sort((a, b) => a.fecha.localeCompare(b.fecha)).map(d => ({ fecha: d.fecha, peso: Number(d.peso) }));

// Avisos de dinero para Telegram (el cron de cada mañana). Sin estado: cada aviso sale una sola vez
// porque mira solo lo que pasó AYER (el día que se cruzó el presupuesto, el cobro que subió…).
// Lunes: resumen de la semana pasada. Día 1: lo que toca apartar este mes para cada hucha.
export function avisosDinero({ movs, perfil = {}, huchas = [] }, hoy) {
  const ayer = sumarDias(hoy, -1), antes = sumarDias(hoy, -2), mes = mesDe(ayer);
  const gasto = (hasta, cat) => redondear(movs.filter(m => m.tipo === 'gasto' && !esTransferencia(m) && mesDe(m.fecha) === mes
    && m.fecha <= hasta && (!cat || m.categoria === cat)).reduce((s, m) => s + Number(m.importe), 0));
  const eur = n => `${n.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;
  const fuera = [];
  // Si ayer era el día 1, "antes" es del mes anterior: no se gastaba nada de este mes, bien.
  const cruza = (tope, cat) => tope > 0 && gasto(ayer, cat) > tope && (mesDe(antes) !== mes || gasto(antes, cat) <= tope);
  if (cruza(Number(perfil.presupuesto))) fuera.push(`Te has pasado del presupuesto del mes: llevas ${eur(gasto(ayer))} de ${eur(Number(perfil.presupuesto))}.`);
  for (const [cat, tope] of Object.entries(perfil.presupuestos ?? {})) {
    if (cruza(Number(tope), cat)) fuera.push(`Te has pasado en ${cat}: ${eur(gasto(ayer, cat))} de ${eur(Number(tope))} este mes.`);
  }
  for (const x of subidas(movs, mes).filter(x => x.fecha === ayer)) fuera.push(`${x.concepto} ha subido: de ${eur(x.antes)} a ${eur(x.ahora)}.`);
  if (aFecha(hoy).getDay() === 1) {
    const semana = movs.filter(m => m.tipo === 'gasto' && !esTransferencia(m) && m.fecha >= sumarDias(hoy, -7) && m.fecha <= ayer);
    if (semana.length) {
      const total = semana.reduce((s, m) => s + Number(m.importe), 0);
      const hormiga = semana.filter(m => Number(m.importe) <= 10).reduce((s, m) => s + Number(m.importe), 0);
      const porCat = new Map();
      for (const m of semana) porCat.set(m.categoria, (porCat.get(m.categoria) ?? 0) + Number(m.importe));
      const top = [...porCat].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, v]) => `${c} ${eur(redondear(v))}`).join(', ');
      fuera.push(`La semana pasada gastaste ${eur(redondear(total))}${hormiga ? ` (${eur(redondear(hormiga))} en gastos pequeños)` : ''}. Lo que más: ${top}.`);
    }
  }
  if (hoy.endsWith('-01')) {
    for (const x of huchas) {
      const r = ritmoHucha(x, hoy);
      if (r) fuera.push(`Este mes toca apartar ${eur(r.alMes)} para «${x.nombre}».`);
    }
  }
  return fuera;
}

/* ---------- tareas que se repiten y metas ---------- */

export const REPETIR = { semana: 'Cada semana', mes: 'Cada mes', trimestre: 'Cada 3 meses' };

// Fecha de la siguiente vez. En meses, mismo día o el último del mes (31 de enero → 28 de febrero).
export function siguienteFecha(fecha, repetir) {
  if (repetir === 'semana') return sumarDias(fecha, 7);
  const n = { mes: 1, trimestre: 3 }[repetir];
  if (!n) return null;
  const mes = sumarMeses(mesDe(fecha), n);
  const [a, m] = mes.split('-').map(Number);
  return `${mes}-${String(Math.min(+fecha.slice(8), new Date(a, m, 0).getDate())).padStart(2, '0')}`;
}

// Al completar una tarea que se repite, la siguiente (o null si no se repite o ya existe).
export function siguienteTarea(t, tareas) {
  const fecha = t.fecha && siguienteFecha(t.fecha, t.repetir);
  if (!fecha || tareas.some(x => x.titulo === t.titulo && x.fecha === fecha)) return null;
  const { titulo, hora, importante, repetir, meta_id } = t;
  return { titulo, hora, importante, repetir, fecha, ...(meta_id && { meta_id }) };
}

// Progreso de una meta: sus tareas hechas, el cumplimiento de sus hábitos y su hucha. Total: la media.
export function progresoMeta(meta, { tareas, habitos, huchas }, hoy) {
  const ts = tareas.filter(t => t.meta_id === meta.id);
  const pcts = habitos.filter(x => x.meta_id === meta.id).map(x => cumplimiento(x, hoy)).filter(p => p != null);
  const hucha = huchas.find(x => x.id === meta.hucha_id);
  const partes = [
    ts.length ? ts.filter(t => t.hecha).length / ts.length : null,
    pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length / 100 : null,
    hucha ? Math.min(1, Number(hucha.apartado) / Number(hucha.objetivo)) : null,
  ].filter(p => p != null);
  return {
    tareas: { hechas: ts.filter(t => t.hecha).length, total: ts.length },
    habitos: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
    hucha: hucha ? { apartado: Number(hucha.apartado), objetivo: Number(hucha.objetivo) } : null,
    total: partes.length ? Math.round((partes.reduce((a, b) => a + b, 0) / partes.length) * 100) : 0,
  };
}

// Media de los últimos `dias` días en cada punto: el peso diario baila (agua, sal), la media no.
export const mediaMovil = (puntos, dias = 7) => puntos.map(p => {
  const ventana = puntos.filter(x => x.fecha <= p.fecha && x.fecha > sumarDias(p.fecha, -dias));
  return { fecha: p.fecha, valor: redondear(ventana.reduce((s, x) => s + x.valor, 0) / ventana.length) };
});

// Entreno: los kilos máximos de un ejercicio cada día que lo hiciste (sin distinguir mayúsculas).
export function marcasEjercicio(entrenos, nombre) {
  const n = nombre.trim().toLowerCase(), max = new Map();
  for (const e of entrenos) {
    if (e.ejercicio.trim().toLowerCase() !== n || !(Number(e.kg) > 0)) continue;
    max.set(e.fecha, Math.max(max.get(e.fecha) ?? 0, Number(e.kg)));
  }
  return [...max].sort((a, b) => a[0].localeCompare(b[0])).map(([fecha, valor]) => ({ fecha, valor }));
}
// ¿Es récord? Más kilos que nunca en ese ejercicio (y no es la primera vez).
export const esRecord = (entrenos, nombre, kg) => {
  const m = marcasEjercicio(entrenos, nombre);
  return m.length > 0 && Number(kg) > Math.max(...m.map(x => x.valor));
};

// Revisión semanal: la semana que empieza en `lunes`, contada hasta `hoy` (los días que aún no han llegado no cuentan).
export function resumenSemana({ movs, habitos, dias, entrenos, tareas, comidas, perfil = {} }, lunes, hoy) {
  const fin = sumarDias(lunes, 6), hasta = fin < hoy ? fin : hoy;
  const enSemana = (f, desde = lunes, a = fin) => f >= desde && f <= a;
  const gastoEntre = (desde, a) => redondear(movs.filter(m => m.tipo === 'gasto' && !esTransferencia(m) && enSemana(m.fecha, desde, a))
    .reduce((s, m) => s + Number(m.importe), 0));
  const porCat = new Map();
  for (const m of movs) if (m.tipo === 'gasto' && !esTransferencia(m) && enSemana(m.fecha)) porCat.set(m.categoria, (porCat.get(m.categoria) ?? 0) + Number(m.importe));
  let tocaban = 0, hechos = 0;
  for (let d = lunes; d <= hasta; d = sumarDias(d, 1)) {
    for (const x of habitos) {
      if (!tocaHabito(x, d) || String(x.creado ?? '').slice(0, 10) > d) continue;
      tocaban++;
      if (x.hechos?.includes(d)) hechos++;
    }
  }
  const conPasos = dias.filter(d => enSemana(d.fecha) && d.pasos != null);
  const objetivo = perfil.objetivo_pasos ?? 10000;
  const pesos = dias.filter(d => enSemana(d.fecha) && d.peso != null).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const ts = tareas.filter(t => t.fecha && enSemana(t.fecha));
  return {
    gastos: gastoEntre(lunes, fin), gastos_semana_anterior: gastoEntre(sumarDias(lunes, -7), sumarDias(lunes, -1)),
    categorias: [...porCat].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([categoria, total]) => ({ categoria, total: redondear(total) })),
    habitos: tocaban ? Math.round((hechos / tocaban) * 100) : null,
    pasos_media: conPasos.length ? Math.round(conPasos.reduce((s, d) => s + d.pasos, 0) / conPasos.length) : null,
    dias_objetivo_pasos: conPasos.filter(d => d.pasos >= objetivo).length,
    peso: pesos.length ? { desde: Number(pesos[0].peso), hasta: Number(pesos.at(-1).peso) } : null,
    dias_entreno: new Set(entrenos.filter(e => enSemana(e.fecha)).map(e => e.fecha)).size,
    tareas: { hechas: ts.filter(t => t.hecha).length, total: ts.length },
    cocinadas: comidas.filter(c => c.hecha && enSemana(c.fecha)).length,
  };
}

/* ---------- hábitos ---------- */

export const tocaHabito = (h, fecha) => (h.dias ?? [0, 1, 2, 3, 4, 5, 6]).includes(diaSemanaIdx(fecha));

// Días seguidos cumplidos (solo cuentan los días en que toca). Hoy sin hacer no rompe la racha:
// aún estás a tiempo.
export function racha(h, hoy) {
  const hechos = new Set(h.hechos ?? []);
  let n = 0;
  let d = hechos.has(hoy) || !tocaHabito(h, hoy) ? hoy : sumarDias(hoy, -1);
  for (let i = 0; i < 400; i++, d = sumarDias(d, -1)) {
    if (!tocaHabito(h, d)) continue;
    if (!hechos.has(d)) break;
    n++;
  }
  return n;
}

// % de días cumplidos entre los que tocaban en los últimos `dias` días (hoy cuenta solo si ya está hecho).
export function cumplimiento(h, hoy, dias = 30) {
  const hechos = new Set(h.hechos ?? []);
  let toca = 0, ok = 0;
  for (let i = hechos.has(hoy) ? 0 : 1; i < dias; i++) {
    const d = sumarDias(hoy, -i);
    if (d < (h.creado ?? '').slice(0, 10) || !tocaHabito(h, d)) continue;
    toca++;
    if (hechos.has(d)) ok++;
  }
  return toca ? Math.round((ok / toca) * 100) : null;
}

/* ---------- salud ---------- */

const ACTIVIDAD = [1.2, 1.375, 1.375, 1.465, 1.55, 1.55, 1.725, 1.725]; // por días de gimnasio a la semana
export const OBJETIVOS = {
  perder: { nombre: 'Perder grasa', kcal: -0.2, proteina: 2.0 },
  recomposicion: { nombre: 'Recomposición', kcal: -0.1, proteina: 2.0 },
  mantener: { nombre: 'Mantenerme en forma', kcal: 0, proteina: 1.6 },
  ganar: { nombre: 'Ganar músculo', kcal: 0.1, proteina: 1.8 },
  fuerza: { nombre: 'Ganar fuerza', kcal: 0.05, proteina: 1.8 },
  resistencia: { nombre: 'Resistencia', kcal: 0, proteina: 1.5 },
};

// Mifflin-St Jeor. Devuelve null si faltan datos.
export function necesidades(p) {
  const { altura, peso, edad, sexo, dias_gym = 3, objetivo = 'mantener' } = p ?? {};
  if (!(altura > 0 && peso > 0 && edad > 0)) return null;
  const tmb = 10 * peso + 6.25 * altura - 5 * edad + (sexo === 'mujer' ? -161 : 5);
  const mantenimiento = tmb * ACTIVIDAD[Math.min(7, Math.max(0, dias_gym))];
  const o = OBJETIVOS[objetivo] ?? OBJETIVOS.mantener;
  // El déficit nunca pasa de 500 kcal: más rápido cuesta músculo y no se sostiene.
  const ajuste = Math.max(-500, mantenimiento * o.kcal);
  return {
    imc: Math.round((peso / (altura / 100) ** 2) * 10) / 10,
    tmb: Math.round(tmb),
    mantenimiento: Math.round(mantenimiento),
    kcal: Math.round((mantenimiento + ajuste) / 10) * 10,
    proteinas: Math.round(peso * o.proteina),
  };
}

/* ---------- Jarvis: acciones que propone la IA ---------- */
// Lo que devuelve el modelo no es de fiar: se valida campo a campo antes de tocar los datos.

export const ACCIONES = ['gasto', 'ingreso', 'tarea', 'completar_tarea', 'habito', 'marcar_habito', 'pasos', 'ejercicio', 'comida', 'planificar_receta', 'ir'];
const RUTAS = ['/', '/dinero', '/dia', '/salud', '/cocina', '/explorar', '/semana', '/lista', '/nueva'];
const MOMENTOS = ['desayuno', 'comida', 'merienda', 'cena'];
const esFecha = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(aFecha(s));
const texto = (s, max = 200) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const num = (n, min, max) => (typeof n === 'number' && isFinite(n) && n >= min && n <= max ? n : null);
const ent = (n, min, max) => (num(n, min, max) == null ? null : Math.round(n));
const esId = s => typeof s === 'string' && /^[\w-]{8,64}$/.test(s);

// Devuelve la acción limpia o null si no se puede ejecutar.
export function limpiarAccion(a, hoy) {
  if (!a || !ACCIONES.includes(a.tipo)) return null;
  const fecha = esFecha(a.fecha) ? a.fecha : hoy;
  switch (a.tipo) {
    case 'gasto': case 'ingreso': {
      const importe = num(a.importe, 0.01, 1e7);
      return importe ? {
        tipo: a.tipo, fecha, importe: redondear(importe), categoria: texto(a.categoria, 40).toLowerCase() || 'otros', concepto: texto(a.texto, 120),
        ...(esId(a.cuenta) && { cuenta_id: a.cuenta }),
      } : null;
    }
    case 'tarea': {
      const titulo = texto(a.texto);
      const hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(a.hora ?? '') ? a.hora : '';
      return titulo ? { tipo: 'tarea', fecha, titulo, hora, importante: a.importante === true } : null;
    }
    case 'habito': {
      const nombre = texto(a.texto, 80);
      const momento = ['mañana', 'tarde', 'noche'].includes(a.momento) ? a.momento : 'cualquiera';
      return nombre ? { tipo: 'habito', nombre, momento } : null;
    }
    case 'completar_tarea': case 'marcar_habito':
      return esId(a.id) ? { tipo: a.tipo, id: a.id, fecha } : null;
    case 'pasos': {
      const pasos = ent(a.numero, 0, 200000);
      return pasos == null ? null : { tipo: 'pasos', fecha, pasos };
    }
    case 'ejercicio': {
      const ejercicio = texto(a.texto, 80);
      return ejercicio ? {
        tipo: 'ejercicio', fecha, ejercicio,
        series: ent(a.series, 1, 50), reps: ent(a.reps, 1, 500), kg: num(a.kg, 0, 1000), minutos: ent(a.minutos, 1, 1440),
      } : null;
    }
    case 'comida': {
      const t = texto(a.texto);
      return t ? {
        tipo: 'comida', fecha, texto: t, momento: MOMENTOS.includes(a.momento) ? a.momento : 'comida',
        kcal: ent(a.numero, 0, 10000), proteinas: ent(a.proteinas, 0, 1000),
      } : null;
    }
    case 'planificar_receta':
      return esId(a.id) && MOMENTOS.includes(a.momento) ? { tipo: 'planificar_receta', id: a.id, fecha, momento: a.momento } : null;
    case 'ir':
      return RUTAS.includes(a.ruta) ? { tipo: 'ir', ruta: a.ruta } : null;
  }
  return null;
}

// Gastos e ingresos fijos: qué movimientos faltan por apuntar hasta hoy. Cada fijo guarda en
// "ultimo" el último mes ya apuntado; se apuntan los meses siguientes cuyo día ya ha llegado.
// Si el día no existe ese mes (31 en abril), va el último día del mes.
export function recurrentesPendientes(recurrentes, hoy) {
  const mesHoy = mesDe(hoy);
  const fuera = [];
  for (const r of recurrentes) {
    for (let mes = sumarMeses(r.ultimo, 1), i = 0; mes <= mesHoy && i < 24; mes = sumarMeses(mes, 1), i++) {
      const [a, m] = mes.split('-').map(Number);
      const dia = Math.min(r.dia, new Date(a, m, 0).getDate());
      const fecha = `${mes}-${String(dia).padStart(2, '0')}`;
      if (fecha > hoy) break;
      fuera.push({ recurrente: r, mes, fecha });
    }
  }
  return fuera;
}

// Al crear un fijo: si su día de este mes ya ha pasado, se da por apuntado (lo habrás metido a mano).
export const ultimoAlCrear = (dia, hoy) => (dia <= +hoy.slice(8) ? mesDe(hoy) : sumarMeses(mesDe(hoy), -1));
