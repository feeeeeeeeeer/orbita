// Función serverless: POST /api/ia  { tarea, … }  con la sesión del usuario (como /api/importar).
//   tarea 'jarvis': { mensaje, historial: [{ rol, texto }], contexto }  → { respuesta, acciones: [...] }
//   tarea 'rutina': { perfil, necesidades }                              → { resumen, dias: [...], cardio, progresion, consejos }
//   tarea 'kcal':   { texto }                                            → { kcal, proteinas, descripcion }
//   tarea 'extracto': { texto? | pdf? (data URL), categorias }           → { movimientos: [{ fecha, concepto, importe, tipo, categoria }] }
// Las acciones de Jarvis las ejecuta el navegador con la sesión del usuario, después de validarlas
// (js/calculos.js → limpiarAccion). Aquí no se escribe nada en la base de datos.
import { pedirIA, autorizado, faltaConfig, enLinea } from './importar.js';

const N = { type: 'NUMBER', nullable: true };
const I = { type: 'INTEGER', nullable: true };
const S = { type: 'STRING', nullable: true };

const SCHEMA_JARVIS = {
  type: 'OBJECT',
  properties: {
    respuesta: { type: 'STRING' },
    acciones: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          tipo: { type: 'STRING', enum: ['gasto', 'ingreso', 'tarea', 'completar_tarea', 'habito', 'marcar_habito', 'pasos', 'ejercicio', 'comida', 'planificar_receta', 'ir'] },
          fecha: S, texto: S, importe: N, categoria: S, hora: S, importante: { type: 'BOOLEAN', nullable: true },
          id: S, cuenta: S, momento: S, numero: N, proteinas: N, series: I, reps: I, kg: N, minutos: I, ruta: S,
        },
        required: ['tipo'],
      },
    },
  },
  required: ['respuesta', 'acciones'],
};

const PROMPT_JARVIS = `Eres JARVIS, el asistente personal de la web de vida del usuario (finanzas, tareas,
hábitos, salud, entrenos, comidas y su recetario). Hablas en español de España, de tú, con
frases cortas, claras y algo de ironía elegante, como un mayordomo muy competente. Nada de emojis.

Tienes un CONTEXTO en JSON con sus datos reales. Reglas:
- Responde solo con lo que sale del contexto. Si un dato no está, dilo; nunca inventes cifras.
- Si te pide apuntar, crear, marcar o planificar algo, añádelo en "acciones" y en "respuesta" confírmalo
  en una frase («Apuntado: 12 € de gasolina»). Si falta un dato imprescindible (el importe de un gasto),
  pregúntalo y no generes la acción.
- Fechas en formato AAAA-MM-DD. «Mañana», «el viernes»… calcúlalos a partir de "hoy" del contexto.
- Importes en euros, positivos. "gasto" o "ingreso" con "categoria" en minúscula (comida, casa,
  transporte, ocio, salud, ropa, suscripciones, nómina, otros…) reutilizando las que ya usa.
  Si dice de qué cuenta (dinero.cuentas: «con la tarjeta», «en BBVA»), pon su "id" en "cuenta";
  si no, déjala vacía y va a la principal. El saldo de cada cuenta está en dinero.cuentas; las huchas,
  en dinero.huchas. "transferencia" es pasar dinero entre sus cuentas: no es gasto ni ingreso.
- "tarea": "texto" es el título; "hora" en HH:MM si la dice; "importante": true si es prioritaria.
- "completar_tarea" y "marcar_habito" llevan el "id" exacto del contexto.
- "habito": "texto" es el nombre y "momento" mañana, tarde o noche si lo indica.
- "pasos": "numero" es el total de pasos del día. "ejercicio": "texto" el nombre, y series, reps, kg o minutos.
- "comida": "texto" lo que ha comido, "momento" (desayuno, comida, merienda, cena), "numero" las kcal
  estimadas y "proteinas" los gramos estimados, con raciones normales en España.
- "planificar_receta": "id" de una receta del contexto, "fecha" y "momento".
- "ir": "ruta" una de /, /dinero, /dia, /salud, /cocina, /explorar, /semana, /lista, /nueva, si pide abrir algo.
- Si pide organizar el día, propón un orden con horas según sus tareas, hábitos y entreno, y crea
  solo las tareas nuevas que haya pedido.
- Para «qué como / qué ceno», sugiere recetas de su recetario (por su título), teniendo en cuenta lo
  que lleva comido hoy, sus kcal objetivo y lo que hace más tiempo que no hace.
- Si no pide ninguna acción, "acciones" va vacía. "respuesta" en texto plano, de unas 90 palabras como
  mucho salvo que pida un plan o un análisis.`;

const SCHEMA_RUTINA = {
  type: 'OBJECT',
  properties: {
    resumen: { type: 'STRING' },
    dias: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          nombre: { type: 'STRING' },
          enfoque: { type: 'STRING' },
          ejercicios: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                nombre: { type: 'STRING' }, series: { type: 'INTEGER' }, reps: { type: 'STRING' },
                descanso_s: { type: 'INTEGER' }, nota: { type: 'STRING' },
              },
              required: ['nombre', 'series', 'reps', 'descanso_s', 'nota'],
            },
          },
        },
        required: ['nombre', 'enfoque', 'ejercicios'],
      },
    },
    cardio: { type: 'STRING' },
    progresion: { type: 'STRING' },
    consejos: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['resumen', 'dias', 'cardio', 'progresion', 'consejos'],
};

const PROMPT_RUTINA = `Eres un entrenador personal titulado. Diseña una rutina de gimnasio semanal para
esta persona, en español de España. Te paso su PERFIL y sus NECESIDADES calculadas (kcal, proteína).

Reglas:
- Exactamente un elemento en "dias" por cada día de gimnasio a la semana (dias_gym).
  Si dias_gym es 0, diseña 3 días de entrenamiento en casa sin material.
- Elige el reparto adecuado: 2-3 días full body; 4 días torso/pierna; 5-6 días empuje/tirón/pierna o similar.
- Ajusta volumen e intensidad a su nivel, objetivo y minutos por sesión (que quepa, con calentamiento).
- Usa solo el material que tiene. Respeta lesiones y preferencias de las notas: evita lo que pueda dañar.
- "nombre" del día corto («Día 1: torso»), "enfoque" en una frase. Entre 4 y 8 ejercicios por día,
  empezando por los compuestos. "reps" como texto («8-10», «12 por lado», «30 s»). "nota": una pista técnica breve.
- "cardio": cuánto y cómo (pasos diarios, cardio suave, HIIT) según el objetivo. "progresion": cómo subir cargas o reps.
- "consejos": 3 o 4 frases concretas sobre alimentación (usa sus kcal y proteína), descanso y constancia.
- "resumen": dos frases explicando por qué esta rutina encaja con su objetivo.`;

const SCHEMA_KCAL = {
  type: 'OBJECT',
  properties: { kcal: { type: 'INTEGER' }, proteinas: { type: 'INTEGER' }, descripcion: { type: 'STRING' } },
  required: ['kcal', 'proteinas', 'descripcion'],
};

const PROMPT_KCAL = `Estima las calorías y los gramos de proteína de lo que ha comido una persona.
Si no dice la cantidad, supón una ración normal en España. Si es una receta con ingredientes para
varias raciones, calcula UNA ración. "descripcion": el nombre corto de la comida, en español, sin cifras.`;

const SCHEMA_EXTRACTO = {
  type: 'OBJECT',
  properties: {
    movimientos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          fecha: { type: 'STRING' }, concepto: { type: 'STRING' }, importe: { type: 'NUMBER' },
          tipo: { type: 'STRING', enum: ['gasto', 'ingreso'] }, categoria: { type: 'STRING' },
        },
        required: ['fecha', 'concepto', 'importe', 'tipo', 'categoria'],
      },
    },
  },
  required: ['movimientos'],
};

const PROMPT_EXTRACTO = `Te paso el extracto de una cuenta bancaria española (CSV, hoja de cálculo pasada a CSV o PDF).
Saca TODOS los movimientos, uno por línea del extracto, sin juntar ni inventar ninguno.
- "fecha": la de la operación (no la de valor), en AAAA-MM-DD. Los extractos españoles ponen DD/MM/AAAA.
- "importe": positivo siempre, en euros. "tipo": "gasto" si sale dinero (cargo, negativo), "ingreso" si entra.
- "concepto": corto y legible, como lo diría una persona («Mercadona», «Netflix», «Nómina Acme»,
  «Bizum de Ana»). Quita números de tarjeta, referencias y códigos.
- "categoria": en minúscula, una de las CATEGORÍAS que te paso si encaja; si ninguna encaja, una palabra nueva.
  Los traspasos entre cuentas propias (traspaso, a/desde cuenta de ahorro, pago de la tarjeta propia) van
  con categoría "transferencia". Un Bizum o una transferencia a otra persona no lo es.
- Ignora las filas de saldo, totales, cabeceras y publicidad. Si no hay ningún movimiento, lista vacía.`;

const recorta = (v, n) => JSON.stringify(v ?? {}).slice(0, n);

// También lo usa el bot de Telegram (api/telegram.js). historial: [{ rol: 'jarvis' | 'yo', texto }]
export async function preguntarJarvis({ mensaje, historial, contexto }) {
  const charla = (Array.isArray(historial) ? historial : []).slice(-10)
    .map(m => `${m.rol === 'jarvis' ? 'JARVIS' : 'USUARIO'}: ${String(m.texto ?? '').slice(0, 1000)}`).join('\n');
  return pedirIA([
    { text: PROMPT_JARVIS },
    { text: `CONTEXTO:\n${recorta(contexto, 60000)}` },
    ...(charla ? [{ text: `CONVERSACIÓN ANTERIOR:\n${charla}` }] : []),
    { text: `USUARIO: ${String(mensaje).slice(0, 2000).trim()}` },
  ], SCHEMA_JARVIS, 0.4);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  const falta = faltaConfig();
  if (falta) return res.status(500).json({ error: falta });
  if (!(await autorizado(req))) return res.status(401).json({ error: 'Esta cuenta no puede usar la IA.' });

  try {
    const d = typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {};
    if (d.tarea === 'jarvis') {
      if (!String(d.mensaje ?? '').trim()) return res.status(400).json({ error: 'Escribe algo.' });
      return res.status(200).json(await preguntarJarvis(d));
    }
    if (d.tarea === 'rutina') {
      return res.status(200).json(await pedirIA([
        { text: PROMPT_RUTINA },
        { text: `PERFIL:\n${recorta(d.perfil, 3000)}\n\nNECESIDADES:\n${recorta(d.necesidades, 500)}` },
      ], SCHEMA_RUTINA, 0.5));
    }
    if (d.tarea === 'kcal') {
      const texto = String(d.texto ?? '').slice(0, 4000).trim();
      if (!texto) return res.status(400).json({ error: 'Escribe lo que has comido.' });
      return res.status(200).json(await pedirIA([{ text: PROMPT_KCAL }, { text: texto }], SCHEMA_KCAL, 0.1));
    }
    if (d.tarea === 'extracto') {
      const texto = String(d.texto ?? '').slice(0, 150000).trim();
      const pdf = /^data:application\/pdf;base64,/.test(d.pdf ?? '') ? d.pdf : null;
      if (!texto && !pdf) return res.status(400).json({ error: 'Sube un CSV, un Excel o un PDF del banco.' });
      const categorias = (Array.isArray(d.categorias) ? d.categorias : []).slice(0, 60).map(c => String(c).slice(0, 40));
      return res.status(200).json(await pedirIA([
        { text: PROMPT_EXTRACTO },
        { text: `CATEGORÍAS: ${categorias.join(', ')}` },
        pdf ? enLinea(pdf) : { text: `EXTRACTO:\n${texto}` },
      ], SCHEMA_EXTRACTO, 0.1));
    }
    res.status(400).json({ error: 'Tarea desconocida.' });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: err.publico ?? `La IA no ha podido contestar. Detalle: ${err.message.slice(0, 300)}` });
  }
}
