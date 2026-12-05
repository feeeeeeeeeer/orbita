// Pruebas del formato de las respuestas de Jarvis: node --test (o npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatear } from '../js/util.js';

test('párrafos, saltos de línea, negrita y listas', () => {
  assert.equal(formatear('Hola\nqué tal\n\nAdiós'), '<p>Hola<br>qué tal</p><p>Adiós</p>');
  assert.equal(formatear('Toca **pierna** hoy'), '<p>Toca <strong>pierna</strong> hoy</p>');
  assert.equal(formatear('- pan\n- leche'), '<ul><li>pan</li><li>leche</li></ul>');
  assert.equal(formatear('1. correo\n2) gym'), '<ol><li>correo</li><li>gym</li></ol>');
  assert.equal(formatear('Plan:\n- uno'), '<p>Plan:<br>- uno</p>'); // lista mezclada con texto: se queda como párrafo
});

test('escapa el HTML que venga en la respuesta', () => {
  assert.equal(formatear('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
});
