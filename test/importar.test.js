// Pruebas del lector de páginas web: node --test (o npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analizarHtml, canonica } from '../api/importar.js';

test('quita el seguimiento de los enlaces de TikTok e Instagram y deja el resto', async () => {
  assert.equal(await canonica('https://www.tiktok.com/@ana/video/7696934623372168468?_r=1&_t=ZG-9AszBkUgIS0'),
    'https://www.tiktok.com/@ana/video/7696934623372168468');
  assert.equal(await canonica('https://www.instagram.com/reel/C1aBcD/?igsh=abc'), 'https://www.instagram.com/reel/C1aBcD/');
  assert.equal(await canonica('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
});

test('lee la receta schema.org aunque venga dentro de @graph', () => {
  const html = `<html><head>
    <meta property="og:title" content="Tortilla de patatas &amp; cebolla">
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[
      {"@type":"WebPage","name":"x"},
      {"@type":["Recipe"],"name":"Tortilla","recipeIngredient":["4 huevos","500 g de patatas"],
       "recipeInstructions":[{"@type":"HowToStep","text":"Fríe las patatas"}],
       "image":{"@type":"ImageObject","url":"https://ejemplo.com/t.jpg"}}]}</script>
    </head><body><nav>menú</nav><p>texto</p></body></html>`;
  const p = analizarHtml(html);
  assert.equal(p.title, 'Tortilla de patatas & cebolla');
  assert.equal(p.image, 'https://ejemplo.com/t.jpg');
  assert.match(p.receta, /500 g de patatas/);
  assert.equal(p.texto, '', 'con receta estructurada no manda el texto de la página');
});

test('sin schema.org saca el texto visible sin menús ni scripts', () => {
  const html = `<head><meta content="https://ig.com/f.jpg" property="og:image">
    <meta property="og:description" content="120 likes - chef: &quot;Pasta con pesto&quot; 200 g de pasta"></head>
    <body><nav>Inicio Blog</nav><script>var x=1</script><h1>Pasta</h1><p>Hierve 200&nbsp;g de pasta.</p></body>`;
  const p = analizarHtml(html);
  assert.equal(p.image, 'https://ig.com/f.jpg', 'og:image con content antes de property');
  assert.match(p.description, /"Pasta con pesto"/);
  assert.equal(p.receta, null);
  assert.match(p.texto, /Hierve 200 g de pasta/);
  assert.doesNotMatch(p.texto, /Inicio Blog|var x/);
});

test('un JSON-LD roto no rompe la lectura', () => {
  const p = analizarHtml('<script type="application/ld+json">{roto</script><p>Hola</p>');
  assert.equal(p.receta, null);
  assert.equal(p.texto, 'Hola');
});

test('receta web en español: se saca entera sin IA', async () => {
  const { recetaSinIA, analizarHtml: leer } = await import('../api/importar.js');
  const html = `<html lang="es-ES"><script type="application/ld+json">{"@type":"Recipe","name":"Bizcocho de yogur",
    "recipeCategory":"Postres","recipeYield":["8","8 raciones"],"totalTime":"PT1H5M",
    "nutrition":{"calories":"310 kcal","proteinContent":"6 g"},
    "recipeIngredient":["3 huevos","1 yogur natural","Harina"],
    "recipeInstructions":[{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Bate los <b>huevos</b>"}]},"Hornea"]}</script></html>`;
  const p = leer(html);
  assert.equal(p.lang, 'es');
  assert.deepEqual(p.web.pasos, ['Bate los huevos', 'Hornea']);
  assert.equal(p.web.tiempo_min, 65);
  assert.equal(p.web.raciones, 8);
  const r = recetaSinIA(p.web, ['huevo', 'yogur', 'pollo']);
  assert.equal(r.momento, 'merienda');
  assert.equal(r.tipo, 'gocheo');
  assert.deepEqual(r.etiquetas, ['yogur'], 'solo etiquetas que ya usas y que aparecen como palabra');
  assert.equal(r.kcal, 310);
  assert.equal(r.proteinas, 6);
});

test('el esquema de Gemini se traduce a JSON Schema para Groq', async () => {
  const { aJsonSchema } = await import('../api/importar.js');
  assert.deepEqual(aJsonSchema({
    type: 'OBJECT', required: ['a'],
    properties: { a: { type: 'STRING', enum: ['x', 'y'] }, b: { type: 'INTEGER', nullable: true }, c: { type: 'ARRAY', items: { type: 'STRING' } } },
  }), {
    type: 'object', required: ['a'], additionalProperties: false,
    properties: { a: { type: 'string', enum: ['x', 'y'] }, b: { type: ['integer', 'null'] }, c: { type: 'array', items: { type: 'string' } } },
  });
});
