// Pruebas del panel de vida: node --test (o npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumenMeses, gastosPorCategoria, racha, cumplimiento, necesidades, limpiarAccion, sumarMeses } from '../js/calculos.js';

const movs = [
  { fecha: '2026-10-01', tipo: 'ingreso', importe: 1800, categoria: 'nómina' },
  { fecha: '2026-10-05', tipo: 'gasto', importe: '650.5', categoria: 'casa' },
  { fecha: '2026-11-01', tipo: 'ingreso', importe: 1800, categoria: 'nómina' },
  { fecha: '2026-11-03', tipo: 'gasto', importe: 40.1, categoria: 'comida' },
  { fecha: '2026-11-04', tipo: 'gasto', importe: 20.2, categoria: 'comida' },
  { fecha: '2026-11-10', tipo: 'gasto', importe: 2000, categoria: 'viajes' },
];

test('suma ingresos, gastos y ahorro neto por mes', () => {
  const r = resumenMeses(movs, '2026-11', 3);
  assert.deepEqual(r.map(m => m.mes), ['2026-09', '2026-10', '2026-11']);
  assert.deepEqual(r[0], { mes: '2026-09', ingresos: 0, gastos: 0, neto: 0 });
  assert.deepEqual(r[1], { mes: '2026-10', ingresos: 1800, gastos: 650.5, neto: 1149.5 });
  assert.equal(r[2].gastos, 2060.3);
  assert.equal(r[2].neto, -260.3);
  assert.equal(sumarMeses('2026-01', -1), '2025-12');
});

test('agrupa los gastos del mes por categoría, de mayor a menor', () => {
  assert.deepEqual(gastosPorCategoria(movs, '2026-11'), [
    { categoria: 'viajes', total: 2000 }, { categoria: 'comida', total: 60.3 },
  ]);
});

test('la racha solo cuenta los días en que toca y hoy sin hacer no la rompe', () => {
  // 2026-11-22 es domingo. Hábito de lunes a viernes, hecho de lunes 16 a viernes 20.
  const h = { dias: [0, 1, 2, 3, 4], hechos: ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'] };
  assert.equal(racha(h, '2026-11-22'), 5);
  assert.equal(racha(h, '2026-11-23'), 5); // lunes aún sin hacer
  assert.equal(racha(h, '2026-11-24'), 0); // el lunes se saltó
  assert.equal(racha({ hechos: ['2026-11-21', '2026-11-22'] }, '2026-11-22'), 2);
  assert.equal(cumplimiento({ creado: '2026-11-19', hechos: ['2026-11-20'] }, '2026-11-22', 30), 33);
});

test('calcula calorías y proteína con Mifflin-St Jeor', () => {
  const n = necesidades({ altura: 180, peso: 80, edad: 30, sexo: 'hombre', dias_gym: 4, objetivo: 'perder' });
  assert.equal(n.tmb, 1780);
  assert.equal(n.mantenimiento, 2759);
  assert.equal(n.kcal, 2260); // déficit limitado a 500
  assert.equal(n.proteinas, 160);
  assert.equal(n.imc, 24.7);
  assert.equal(necesidades({ altura: 180 }), null);
});

test('valida las acciones que propone Jarvis', () => {
  const hoy = '2026-11-22';
  assert.deepEqual(limpiarAccion({ tipo: 'gasto', importe: 12.345, categoria: 'Transporte', texto: 'Gasolina' }, hoy),
    { tipo: 'gasto', fecha: hoy, importe: 12.35, categoria: 'transporte', concepto: 'Gasolina' });
  assert.equal(limpiarAccion({ tipo: 'gasto', importe: -5 }, hoy), null);
  assert.equal(limpiarAccion({ tipo: 'borrar_todo' }, hoy), null);
  assert.equal(limpiarAccion({ tipo: 'ir', ruta: 'https://malo.com' }, hoy), null);
  assert.equal(limpiarAccion({ tipo: 'tarea', texto: 'Llamar', hora: '25:00' }, hoy).hora, '');
  assert.equal(limpiarAccion({ tipo: 'tarea', texto: 'Llamar', fecha: 'mañana' }, hoy).fecha, hoy);
  assert.equal(limpiarAccion({ tipo: 'completar_tarea', id: "x' or 1=1" }, hoy), null);
  assert.deepEqual(limpiarAccion({ tipo: 'pasos', numero: 8432.4 }, hoy), { tipo: 'pasos', fecha: hoy, pasos: 8432 });
});

test('gastos fijos: apunta los meses que faltan cuando llega su día', async () => {
  const { recurrentesPendientes, ultimoAlCrear } = await import('../js/calculos.js');
  const alquiler = { id: 'a', dia: 1, ultimo: '2026-10' };
  const gym = { id: 'g', dia: 31, ultimo: '2026-10' };
  const p = recurrentesPendientes([alquiler, gym], '2026-12-05');
  assert.deepEqual(p.map(x => `${x.recurrente.id} ${x.fecha}`), ['a 2026-11-01', 'a 2026-12-01', 'g 2026-11-30']);
  assert.deepEqual(recurrentesPendientes([{ dia: 10, ultimo: '2026-12' }], '2026-12-20'), [], 'el mes ya apuntado no se repite');
  assert.equal(ultimoAlCrear(1, '2026-12-05'), '2026-12', 'su día ya pasó: este mes se da por apuntado');
  assert.equal(ultimoAlCrear(20, '2026-12-05'), '2026-11', 'aún no ha llegado: se apunta este mes');
});

import { gastosHormiga, subidas, proximoMes } from '../js/calculos.js';

test('gastos hormiga: pequeños, repetidos y a un año', () => {
  const m = [
    { fecha: '2026-12-01', tipo: 'gasto', importe: 2.5, categoria: 'ocio', concepto: 'Café' },
    { fecha: '2026-12-03', tipo: 'gasto', importe: 2.5, categoria: 'ocio', concepto: 'café' },
    { fecha: '2026-12-04', tipo: 'gasto', importe: 9, categoria: 'ocio', concepto: 'Cine' },
    { fecha: '2026-12-05', tipo: 'gasto', importe: 60, categoria: 'súper', concepto: 'Café' },
    { fecha: '2026-11-05', tipo: 'gasto', importe: 2.5, categoria: 'ocio', concepto: 'Café' },
  ];
  assert.deepEqual(gastosHormiga(m, '2026-12'), [{ concepto: 'Café', veces: 2, total: 5, anual: 60 }]);
});

test('subidas: mismo cobro único que antes costaba menos', () => {
  const m = [
    { fecha: '2026-10-10', tipo: 'gasto', importe: 10.99, concepto: 'Netflix' },
    { fecha: '2026-12-10', tipo: 'gasto', importe: 12.99, concepto: 'netflix' },
    { fecha: '2026-11-02', tipo: 'gasto', importe: 30, concepto: 'Mercadona' },
    { fecha: '2026-12-02', tipo: 'gasto', importe: 50, concepto: 'Mercadona' },
    { fecha: '2026-12-09', tipo: 'gasto', importe: 40, concepto: 'Mercadona' },
    { fecha: '2026-11-01', tipo: 'gasto', importe: 9, concepto: 'Gym' },
    { fecha: '2026-12-01', tipo: 'gasto', importe: 8, concepto: 'Gym' },
  ];
  assert.deepEqual(subidas(m, '2026-12'), [{ concepto: 'netflix', fecha: '2026-12-10', antes: 10.99, ahora: 12.99, subida: 2 }]);
});

test('próximo mes: siguiente cobro de cada fijo y lo libre', () => {
  const f = [
    { tipo: 'ingreso', importe: 1800, dia: 1, concepto: 'Nómina' },
    { tipo: 'gasto', importe: 700, dia: 31, concepto: 'Alquiler' },
    { tipo: 'gasto', importe: '12.5', dia: 15, concepto: 'Gym' },
  ];
  const r = proximoMes(f, '2026-02-15');
  assert.deepEqual(r.cobros.map(c => c.fecha), ['2026-02-28', '2026-03-01', '2026-03-15']);
  assert.deepEqual([r.entra, r.sale, r.libre], [1800, 712.5, 1087.5]);
});

import { saldo, deCuenta, marcarRepetidos, categoriasRecordadas } from '../js/calculos.js';

test('cuentas: lo que no tiene cuenta es de la primera, y el saldo parte del inicial', () => {
  const cuentas = [{ id: 'a', saldo_inicial: 1000, desde: '2026-12-10' }, { id: 'b', saldo_inicial: '50.5', desde: '2026-12-01' }];
  const m = [
    { fecha: '2026-12-10', tipo: 'gasto', importe: 30 },
    { fecha: '2026-12-11', tipo: 'gasto', importe: 20.25 },
    { fecha: '2026-12-12', tipo: 'ingreso', importe: 100, cuenta_id: 'a' },
    { fecha: '2026-12-12', tipo: 'gasto', importe: 10, cuenta_id: 'b' },
  ];
  assert.equal(saldo(cuentas[0], m, cuentas), 1079.75);
  assert.equal(saldo(cuentas[1], m, cuentas), 40.5);
  assert.equal(deCuenta(m, 'b', cuentas).length, 1);
  assert.equal(deCuenta(m, null, cuentas).length, 4);
});

test('extracto: marca repetidos contando las veces', () => {
  const ya = [{ fecha: '2026-12-01', tipo: 'gasto', importe: 2.5, concepto: 'Café' }];
  const nuevos = [
    { fecha: '2026-12-01', tipo: 'gasto', importe: '2.50', concepto: 'café' },
    { fecha: '2026-12-01', tipo: 'gasto', importe: 2.5, concepto: 'Café' },
    { fecha: '2026-12-02', tipo: 'gasto', importe: 2.5, concepto: 'Café' },
  ];
  assert.deepEqual(marcarRepetidos(nuevos, ya).map(m => m.repetido), [true, false, false]);
});

test('extracto: recuerda la última categoría puesta a cada concepto', () => {
  const r = categoriasRecordadas([
    { fecha: '2026-12-05', concepto: 'Amazon', categoria: 'casa' },
    { fecha: '2026-11-01', concepto: 'amazon', categoria: 'otros' },
    { fecha: '2026-12-01', concepto: '', categoria: 'súper' },
  ]);
  assert.equal(r.get('amazon'), 'casa');
  assert.equal(r.size, 1);
});

import { otraMitad, ritmoHucha, serieDePeso, gastosHormiga as hormiga2 } from '../js/calculos.js';

test('transferencias: fuera de ingresos, gastos y hormiga, pero dentro del saldo', () => {
  const cuentas = [{ id: 'a', saldo_inicial: 1000, desde: '2026-11-30' }, { id: 'b', saldo_inicial: 0, desde: '2026-11-30' }];
  const m = [
    { id: '1', fecha: '2026-12-01', tipo: 'gasto', importe: 5, categoria: 'transferencia', cuenta_id: 'a' },
    { id: '2', fecha: '2026-12-01', tipo: 'ingreso', importe: 5, categoria: 'transferencia', cuenta_id: 'b' },
    { id: '3', fecha: '2026-12-02', tipo: 'gasto', importe: 5, categoria: 'transferencia', cuenta_id: 'a' },
  ];
  assert.deepEqual(resumenMeses(m, '2026-12', 1)[0], { mes: '2026-12', ingresos: 0, gastos: 0, neto: 0 });
  assert.deepEqual(gastosPorCategoria(m, '2026-12'), []);
  assert.deepEqual(hormiga2(m, '2026-12'), []);
  assert.equal(saldo(cuentas[0], m, cuentas), 990);
  assert.equal(otraMitad(m[0], m, cuentas)?.id, '2');
  assert.equal(otraMitad(m[2], m, cuentas), undefined);
});

test('huchas: cuánto apartar al mes', () => {
  assert.deepEqual(ritmoHucha({ objetivo: 1200, apartado: 200, fecha: '2027-06-30' }, '2026-12-30'), { meses: 6, alMes: 166.67 });
  assert.deepEqual(ritmoHucha({ objetivo: 100, apartado: 0, fecha: '2026-12-31' }, '2026-12-30'), { meses: 1, alMes: 100 });
  assert.equal(ritmoHucha({ objetivo: 100, apartado: 100, fecha: '2027-01-01' }, '2026-12-30'), null);
  assert.equal(ritmoHucha({ objetivo: 100, apartado: 0, fecha: null }, '2026-12-30'), null);
});

test('peso: solo los días con peso, en orden', () => {
  const d = [{ fecha: '2026-12-20', peso: '80.5' }, { fecha: '2026-12-01', peso: 82 }, { fecha: '2026-12-10', pasos: 9000 }, { fecha: '2025-01-01', peso: 90 }];
  assert.deepEqual(serieDePeso(d, '2026-12-30'), [{ fecha: '2026-12-01', peso: 82 }, { fecha: '2026-12-20', peso: 80.5 }]);
});

test('jarvis: gasto con cuenta solo si el id tiene forma de id', () => {
  assert.equal(limpiarAccion({ tipo: 'gasto', importe: 5, cuenta: 'abcdef12-3456' }, '2026-12-30').cuenta_id, 'abcdef12-3456');
  assert.equal(limpiarAccion({ tipo: 'gasto', importe: 5, cuenta: "x' or 1" }, '2026-12-30').cuenta_id, undefined);
});

import { avisosDinero } from '../js/calculos.js';

test('avisos: presupuesto cruzado ayer, subida de ayer, resumen del lunes y huchas el día 1', () => {
  const movs = [
    { fecha: '2027-02-01', tipo: 'gasto', importe: 900, categoria: 'casa', concepto: 'Alquiler' },
    { fecha: '2027-02-07', tipo: 'gasto', importe: 150, categoria: 'ocio', concepto: 'Concierto' },
    { fecha: '2027-01-14', tipo: 'gasto', importe: 10.99, categoria: 'suscripciones', concepto: 'Netflix' },
    { fecha: '2027-02-07', tipo: 'gasto', importe: 12.99, categoria: 'suscripciones', concepto: 'Netflix' },
    { fecha: '2027-02-07', tipo: 'gasto', importe: 500, categoria: 'transferencia', concepto: 'A ahorro' },
  ];
  const perfil = { presupuesto: 1000, presupuestos: { ocio: 100, casa: 2000 } };
  // 2027-02-08 es lunes: ayer (domingo 7) se cruzaron el presupuesto y el de ocio, y subió Netflix.
  const a = avisosDinero({ movs, perfil }, '2027-02-08');
  assert.equal(a.length, 4);
  assert.match(a[0], /presupuesto del mes: llevas 1062,99 € de 1000 €/);
  assert.match(a[1], /ocio: 150 € de 100 €/);
  assert.match(a[2], /Netflix ha subido: de 10,99 € a 12,99 €/);
  assert.match(a[3], /semana pasada gastaste 1062,99 €\. Lo que más: casa 900 €, ocio 150 €/);
  // Al día siguiente ya no se repite nada.
  assert.deepEqual(avisosDinero({ movs, perfil }, '2027-02-09'), []);
  const h = avisosDinero({ movs: [], huchas: [{ nombre: 'Viaje', objetivo: 600, apartado: 0, fecha: '2027-06-30' }] }, '2027-03-01');
  assert.deepEqual(h, ['Este mes toca apartar 200 € para «Viaje».']);
});

import { siguienteFecha, siguienteTarea, progresoMeta } from '../js/calculos.js';

test('tareas que se repiten: la siguiente fecha y sin duplicar', () => {
  assert.equal(siguienteFecha('2026-12-29', 'semana'), '2027-01-05');
  assert.equal(siguienteFecha('2027-01-31', 'mes'), '2027-02-28');
  assert.equal(siguienteFecha('2026-11-30', 'trimestre'), '2027-02-28');
  assert.equal(siguienteFecha('2026-11-30', null), null);
  const t = { id: 'x', titulo: 'Regar', fecha: '2026-12-29', repetir: 'semana', hora: '', importante: false, hecha: true };
  assert.deepEqual(siguienteTarea(t, [t]), { titulo: 'Regar', hora: '', importante: false, repetir: 'semana', fecha: '2027-01-05' });
  assert.equal(siguienteTarea(t, [t, { titulo: 'Regar', fecha: '2027-01-05' }]), null);
  assert.equal(siguienteTarea({ ...t, fecha: null }, [t]), null);
});

test('metas: media de tareas, hábitos y hucha', () => {
  const meta = { id: 'm', hucha_id: 'h' };
  const p = progresoMeta(meta, {
    tareas: [{ meta_id: 'm', hecha: true }, { meta_id: 'm', hecha: false }, { meta_id: 'otra', hecha: true }],
    habitos: [],
    huchas: [{ id: 'h', apartado: 300, objetivo: 1000 }],
  }, '2026-12-30');
  assert.deepEqual(p, { tareas: { hechas: 1, total: 2 }, habitos: null, hucha: { apartado: 300, objetivo: 1000 }, total: 40 });
  assert.equal(progresoMeta({ id: 'z' }, { tareas: [], habitos: [], huchas: [] }, '2026-12-30').total, 0);
});

import { buenosDias } from '../js/jarvis-nucleo.js';

test('buenos días: tareas de hoy, pendientes, hábitos, menú y pasos de ayer', () => {
  const l = buenosDias({
    tareas: [
      { titulo: 'Médico', fecha: '2026-12-30', hora: '10:00', importante: false, hecha: false },
      { titulo: 'Informe', fecha: '2026-12-30', hora: '', importante: true, hecha: false },
      { titulo: 'Hecha', fecha: '2026-12-30', hecha: true },
      { titulo: 'Vieja', fecha: '2026-12-01', hecha: false },
    ],
    habitos: [{ nombre: 'Leer', dias: [0, 1, 2, 3, 4, 5, 6] }, { nombre: 'Correr', dias: [6] }],
    dias: [{ fecha: '2026-12-29', pasos: 8400 }],
    perfil: {}, recetas: [{ id: 'r', titulo: 'Lentejas' }], comidas: [{ fecha: '2026-12-30', momento: 'comida', receta_id: 'r' }],
  }, '2026-12-30');
  assert.deepEqual(l, [
    'Hoy: ★ Informe · 10:00 Médico.',
    'Tienes 1 tarea pendiente de días anteriores.',
    'Hábitos: Leer.',
    'Menú: comida, Lentejas.',
    'Ayer caminaste 8400 pasos (tu objetivo: 10.000).',
  ]);
  assert.deepEqual(buenosDias({ tareas: [], habitos: [], dias: [], recetas: [], comidas: [] }, '2026-12-30'), []);
});

import { mediaMovil, marcasEjercicio, esRecord } from '../js/calculos.js';

test('peso: media de 7 días', () => {
  const m = mediaMovil([{ fecha: '2026-12-01', valor: 80 }, { fecha: '2026-12-03', valor: 81 }, { fecha: '2026-12-09', valor: 79 }]);
  assert.deepEqual(m.map(x => x.valor), [80, 80.5, 80]);
});

test('entreno: máximo por día y récords', () => {
  const e = [
    { fecha: '2026-12-01', ejercicio: 'Press banca', kg: 60 }, { fecha: '2026-12-01', ejercicio: 'press banca ', kg: '62.5' },
    { fecha: '2026-12-08', ejercicio: 'Press banca', kg: 65 }, { fecha: '2026-12-08', ejercicio: 'Correr', minutos: 30 },
  ];
  assert.deepEqual(marcasEjercicio(e, 'PRESS BANCA'), [{ fecha: '2026-12-01', valor: 62.5 }, { fecha: '2026-12-08', valor: 65 }]);
  assert.equal(esRecord(e, 'Press banca', 70), true);
  assert.equal(esRecord(e, 'Press banca', 65), false);
  assert.equal(esRecord(e, 'Sentadilla', 100), false);
});

import { resumenSemana } from '../js/calculos.js';

test('revisión semanal: junta dinero, hábitos, pasos, peso, entreno, tareas y cocina', () => {
  const r = resumenSemana({
    movs: [
      { fecha: '2026-12-28', tipo: 'gasto', importe: 30, categoria: 'súper' }, { fecha: '2026-12-29', tipo: 'gasto', importe: 12, categoria: 'ocio' },
      { fecha: '2026-12-29', tipo: 'gasto', importe: 500, categoria: 'transferencia' }, { fecha: '2026-12-22', tipo: 'gasto', importe: 50, categoria: 'súper' },
    ],
    habitos: [{ nombre: 'Leer', dias: [0, 1, 2, 3, 4, 5, 6], hechos: ['2026-12-28'], creado: '2026-01-01T00:00:00Z' }],
    dias: [{ fecha: '2026-12-28', pasos: 12000, peso: 80 }, { fecha: '2026-12-29', pasos: 6000, peso: '79.6' }],
    entrenos: [{ fecha: '2026-12-28' }, { fecha: '2026-12-28' }],
    tareas: [{ fecha: '2026-12-28', hecha: true }, { fecha: '2026-12-30', hecha: false }, { fecha: null, hecha: false }],
    comidas: [{ fecha: '2026-12-28', hecha: true }, { fecha: '2026-12-29', hecha: false }],
  }, '2026-12-28', '2026-12-29');
  assert.deepEqual(r, {
    gastos: 42, gastos_semana_anterior: 50, categorias: [{ categoria: 'súper', total: 30 }, { categoria: 'ocio', total: 12 }],
    habitos: 50, pasos_media: 9000, dias_objetivo_pasos: 1, peso: { desde: 80, hasta: 79.6 },
    dias_entreno: 1, tareas: { hechas: 1, total: 2 }, cocinadas: 1,
  });
});
