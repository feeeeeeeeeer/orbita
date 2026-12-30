// Junta los ingredientes de varias recetas en una lista de la compra y escala cantidades por raciones.
// "200 g de arroz" + "0,1 kg de arroz" → "300 g de arroz"; lo que no se entiende se deja tal cual.
// ponytail: no convierte entre unidades distintas (2 tazas vs 300 g se quedan en dos líneas).

const UNIDADES = {
  g: 'g', gr: 'g', grs: 'g', gramo: 'g', gramos: 'g', kg: 'kg', kilo: 'kg', kilos: 'kg',
  ml: 'ml', cl: 'cl', l: 'l', litro: 'l', litros: 'l',
  cucharada: 'cucharada', cucharadas: 'cucharada', cda: 'cucharada', cdas: 'cucharada',
  cucharadita: 'cucharadita', cucharaditas: 'cucharadita', cdta: 'cucharadita', cdtas: 'cucharadita',
  taza: 'taza', tazas: 'taza', vaso: 'vaso', vasos: 'vaso',
  diente: 'diente', dientes: 'diente', lata: 'lata', latas: 'lata', sobre: 'sobre', sobres: 'sobre',
  loncha: 'loncha', lonchas: 'loncha', rebanada: 'rebanada', rebanadas: 'rebanada',
  pizca: 'pizca', pizcas: 'pizca', unidad: '', unidades: '',
};
// Para sumar kg con g o l con ml, todo se pasa a la unidad pequeña.
const BASE = { kg: ['g', 1000], l: ['ml', 1000], cl: ['ml', 10] };
const PALABRAS = { un: 1, una: 1, uno: 1, medio: 0.5, media: 0.5, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };

const normalizar = s => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .replace(/\(.*?\)/g, '').replace(/[.,;:]+$/, '').replace(/\s+/g, ' ').trim();

function numero(t) {
  t = t.toLowerCase();
  if (t in PALABRAS) return PALABRAS[t];
  if (t.includes('/')) { const [a, b] = t.split('/').map(Number); return b ? a / b : NaN; }
  return Number(t.replace(',', '.'));
}

// "400 g de carne picada" → { cantidad: 400, unidad: 'g', nombre: 'carne picada' }
export function leerIngrediente(texto) {
  const m = texto.trim().match(/^(\d+(?:[.,]\d+)?|\d+\/\d+|un|una|uno|medio|media|dos|tres|cuatro|cinco|seis)\s+(?:(\p{L}+)\.?\s+)?(?:de\s+)?(.+)$/iu)
    ?? texto.trim().match(/^(\d+(?:[.,]\d+)?)(g|kg|ml|l|cl)\s+(?:de\s+)?(.+)$/iu);
  if (!m) return null;
  let cantidad = numero(m[1]);
  let unidad = m[2] ? UNIDADES[m[2].toLowerCase()] : '';
  let nombre = m[3];
  // La palabra tras el número no era una unidad ("2 huevos grandes"): forma parte del nombre.
  if (m[2] && unidad === undefined) { nombre = `${m[2]} ${m[3]}`; unidad = ''; }
  if (!Number.isFinite(cantidad)) return null;
  if (BASE[unidad]) { cantidad *= BASE[unidad][1]; unidad = BASE[unidad][0]; }
  return { cantidad, unidad, nombre: nombre.trim() };
}

const CONTABLES = ['', 'diente', 'lata', 'sobre', 'loncha', 'rebanada'];

// Redondeos de cocina: 333,3 g → 335 g; 0,67 cucharadas → 0,75. En la compra, 1,5 huevos → 2.
function redondear(n, unidad, compra) {
  if (unidad === 'g' || unidad === 'ml') return n < 10 ? Math.round(n * 10) / 10 : n < 100 ? Math.round(n) : Math.round(n / 5) * 5;
  if (compra && CONTABLES.includes(unidad)) return Math.ceil(n - 1e-9);
  return Math.max(0.25, Math.round(n * 4) / 4);
}
const formatoNumero = n => String(Math.round(n * 100) / 100).replace('.', ',');

function formato({ cantidad, unidad, nombre }, compra = false) {
  cantidad = redondear(cantidad, unidad, compra);
  // 1500 g → 1,5 kg; 1200 ml → 1,2 l
  if (unidad === 'g' && cantidad >= 1000) [cantidad, unidad] = [cantidad / 1000, 'kg'];
  if (unidad === 'ml' && cantidad >= 1000) [cantidad, unidad] = [cantidad / 1000, 'l'];
  const plural = cantidad !== 1 && /^(cucharada|cucharadita|taza|vaso|diente|lata|sobre|loncha|rebanada|pizca)$/.test(unidad) ? 's' : '';
  if (unidad) return `${formatoNumero(cantidad)} ${unidad}${plural} de ${nombre}`;
  return `${formatoNumero(cantidad)} ${concordar(nombre, cantidad > 1)}`;
}

// "2 cebolla morada" → "2 cebollas moradas" y "1 huevos grandes" → "1 huevo grande": cambia el número
// del nombre y sus adjetivos, hasta la primera palabra como "de" o "con" ("1 diente de ajos" no se toca).
// ponytail: solo palabras acabadas en vocal (+ s); "1 nueces" → "1 nuece". Diccionario si molesta.
function concordar(nombre, plural) {
  const palabras = nombre.split(' ');
  for (let i = 0; i < palabras.length && !/^(de|del|con|para|sin|o|y|a|al|en|\()/i.test(palabras[i]); i++) {
    palabras[i] = plural ? palabras[i].replace(/^(\p{L}*[aeiouáéó])$/iu, '$1s') : palabras[i].replace(/^(\p{L}*[aeiouáéó])s$/iu, '$1');
  }
  return palabras.join(' ');
}

// Una pizca es una pizca: no se escala ni con las raciones ni con las personas.
const factorDe = (p, factor) => (p?.unidad === 'pizca' ? 1 : factor);

// "400 g de carne" × 0,5 → "200 g de carne". Si no entiende la cantidad, lo deja igual.
export function escalar(texto, factor) {
  const p = factor !== 1 && leerIngrediente(texto);
  return p && factorDe(p, factor) !== 1 ? formato({ ...p, cantidad: p.cantidad * factor }) : texto;
}

// ingredientes: [{ texto, receta, factor? }] → [{ clave, texto, recetas: [títulos] }] ordenado por nombre.
// factor escala la cantidad (raciones que vas a hacer / raciones de la receta).
export function juntarIngredientes(ingredientes) {
  const grupos = new Map();
  for (const { texto, receta, factor = 1 } of ingredientes) {
    const p = leerIngrediente(texto);
    if (p) p.cantidad *= factorDe(p, factor);
    const clave = p ? `${normalizar(p.nombre)}|${p.unidad}` : normalizar(texto);
    const g = grupos.get(clave);
    if (!g) grupos.set(clave, { clave, p, texto: texto.trim(), recetas: [receta] });
    else {
      if (p) g.p.cantidad += p.cantidad;
      if (!g.recetas.includes(receta)) g.recetas.push(receta);
    }
  }
  return [...grupos.values()]
    .map(g => ({ clave: g.clave, texto: g.p ? formato(g.p, true) : g.texto, recetas: g.recetas }))
    .sort((a, b) => a.clave.localeCompare(b.clave, 'es'));
}

// «¿Qué hago con lo que tengo?»: ordena las recetas por cuántas cosas de las que tienes usan y,
// a igualdad, por lo poco que te falta. Lo básico de la despensa (sal, aceite…) no cuenta como falta.
// ponytail: «pollo» encuentra «pechuga de pollo», pero «huevo» no encuentra «yemas».
const BASICOS = /\b(sal|aceite|agua|pimienta|azucar|vinagre|harina|oregano|perejil)\b/;
const raiz = p => p.replace(/(es|s)$/, '');

// Despensa: ¿este ingrediente de la lista ya lo tienes en casa? «200 g de arroz» con «arroz» → sí.
export const enDespensa = (texto, despensa) => {
  const t = normalizar(texto);
  return despensa.some(d => { const r = raiz(normalizar(d)); return r.length > 1 && t.includes(r); });
};

export function conLoQueTengo(recetas, texto) {
  const tengo = [...new Set(texto.split(/,|\by\b|\n/).map(normalizar).filter(p => p.length > 1).map(raiz))];
  if (!tengo.length) return [];
  return recetas.map(r => {
    const ings = r.ingredientes.map(normalizar);
    const usa = tengo.filter(t => ings.some(i => i.includes(t)));
    const faltan = ings.filter(i => !BASICOS.test(i) && !tengo.some(t => i.includes(t))).length;
    return { ...r, usa: usa.length, faltan };
  }).filter(r => r.usa).sort((a, b) => b.usa - a.usa || a.faltan - b.faltan);
}
