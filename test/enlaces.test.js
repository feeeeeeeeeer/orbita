// Pruebas de los enlaces: node --test (o npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claveEnlace, primerEnlace, videoEmbed } from '../js/enlaces.js';

test('el mismo vídeo con distintos adornos da la misma clave', () => {
  assert.equal(claveEnlace('https://www.tiktok.com/@chef/video/7312345678901234567?is_from_webapp=1'),
    claveEnlace('https://m.tiktok.com/@chef/video/7312345678901234567'));
  assert.equal(claveEnlace('https://www.instagram.com/reel/C1aBcD-2xyz/?igsh=abc'),
    claveEnlace('https://instagram.com/p/C1aBcD-2xyz/'));
  assert.equal(claveEnlace('https://youtu.be/dQw4w9WgXcQ?si=x'), claveEnlace('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'));
  assert.equal(claveEnlace('https://www.recetas.com/tortilla/?utm_source=x'), 'recetas.com/tortilla');
});

test('vídeos distintos no se confunden', () => {
  assert.notEqual(claveEnlace('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), claveEnlace('https://www.youtube.com/watch?v=aaaaaaaaaaa'));
  assert.notEqual(claveEnlace('https://web.com/a'), claveEnlace('https://web.com/b'));
});

test('saca el enlace del texto que comparte otra app', () => {
  assert.equal(primerEnlace('Mira esta receta 😍 https://vm.tiktok.com/ZMxyz/ #fyp'), 'https://vm.tiktok.com/ZMxyz/');
  assert.equal(primerEnlace('sin enlace'), '');
  assert.equal(primerEnlace(null), '');
});

test('reproductor embebido de cada red', () => {
  assert.equal(videoEmbed('https://www.instagram.com/reels/C1aBcD/').src, 'https://www.instagram.com/reel/C1aBcD/embed');
  assert.equal(videoEmbed('https://youtube.com/shorts/dQw4w9WgXcQ').vertical, true);
  assert.equal(videoEmbed('https://web.com/receta'), null);
});
