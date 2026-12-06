// Cálculos del panel de vida, sin red ni DOM (así se prueban con node --test).
// Fechas siempre 'AAAA-MM-DD' en hora local; meses 'AAAA-MM'.

import { aFecha, sumarDias } from './util.js';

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

// Los n meses que acaban en `hasta`, del más antiguo al más reciente, con sus totales.
export function resumenMeses(movimientos, hasta, n = 6) {
  const meses = Array.from({ length: n }, (_, i) => sumarMeses(hasta, i - n + 1));
  return meses.map(mes => {
    const del = movimientos.filter(m => mesDe(m.fecha) === mes);
    const suma = tipo => redondear(del.filter(m => m.tipo === tipo).reduce((s, m) => s + Number(m.importe), 0));
    const ingresos = suma('ingreso'), gastos = suma('gasto');
    return { mes, ingresos, gastos, neto: redondear(ingresos - gastos) };
  });
}

export function gastosPorCategoria(movimientos, mes) {
  const t = new Map();
  for (const m of movimientos) {
    if (m.tipo === 'gasto' && mesDe(m.fecha) === mes) t.set(m.categoria, (t.get(m.categoria) ?? 0) + Number(m.importe));
  }
  return [...t].map(([categoria, total]) => ({ categoria, total: redondear(total) })).sort((a, b) => b.total - a.total);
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
      return importe ? { tipo: a.tipo, fecha, importe: redondear(importe), categoria: texto(a.categoria, 40).toLowerCase() || 'otros', concepto: texto(a.texto, 120) } : null;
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
