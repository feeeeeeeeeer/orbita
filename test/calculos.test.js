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
