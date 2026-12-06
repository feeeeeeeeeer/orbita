import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armarContexto, ejecutarAcciones } from '../js/jarvis-nucleo.js';

test('ejecutarAcciones guarda lo válido y descarta lo inventado', async () => {
  const guardado = [];
  const db = { guardarFila: async (t, f) => guardado.push([t, f]), guardarDia: async (fecha, c) => guardado.push(['dias', { fecha, ...c }]) };
  const { hechos } = await ejecutarAcciones([
    { tipo: 'gasto', importe: 15, categoria: 'Comida', texto: 'menú' },
    { tipo: 'tarea', texto: 'Reunión', hora: '15:00' },
    { tipo: 'pasos', numero: 50000 },
    { tipo: 'borrar_todo' },
    { tipo: 'gasto', importe: -3 },
  ], db, '2026-12-06');
  assert.deepEqual(guardado.map(([t]) => t), ['movimientos', 'tareas', 'dias']);
  assert.equal(guardado[0][1].categoria, 'comida');
  assert.equal(guardado[1][1].fecha, '2026-12-06');
  assert.equal(hechos.length, 3);
});

test('armarContexto solo manda el recetario si se habla de comer', () => {
  const datos = { tareas: [], habitos: [], movs: [], dias: [], ingestas: [], entrenos: [], perfil: {}, recetas: [{ id: 'r1', titulo: 'Lentejas' }], comidas: [] };
  assert.equal(armarContexto(datos, { h: '2026-12-06', hora: '10:00', charla: 'he gastado 15 €' }).recetas, undefined);
  assert.equal(armarContexto(datos, { h: '2026-12-06', hora: '10:00', charla: '¿qué ceno hoy?' }).recetas.length, 1);
});
