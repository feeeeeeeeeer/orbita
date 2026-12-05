// Utilidades compartidas por las vistas (recetario, panel de vida y Jarvis).

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
export const normalizarTexto = s => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('toast--on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('toast--on'), 3200);
}

export function momentoAhora(h = new Date().getHours()) {
  if (h >= 5 && h < 12) return 'desayuno';
  if (h >= 12 && h < 17) return 'comida';
  if (h >= 17 && h < 20) return 'merienda';
  return 'cena';
}

/* ---------- fechas (siempre 'AAAA-MM-DD' en hora local) ---------- */

export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const aFecha = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
export const hoy = () => iso(new Date());
export const sumarDias = (s, n) => { const d = aFecha(s); d.setDate(d.getDate() + n); return iso(d); };
export const lunesDe = s => sumarDias(s, -((aFecha(s).getDay() + 6) % 7));
export const fechaCorta = s => aFecha(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
export const diaSemana = s => aFecha(s).toLocaleDateString('es-ES', { weekday: 'long' });
export const fechaValida = d => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && !isNaN(aFecha(d));
export const nombreMes = mes => aFecha(`${mes}-01`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

/* ---------- números ---------- */

const EUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const EUR0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const euros = (n, decimales = true) => (decimales ? EUR : EUR0).format(n);
export const numero = n => new Intl.NumberFormat('es-ES').format(n);

// Texto de la IA: párrafos, saltos de línea, **negrita** y listas con «- » o «1. ».
export function formatear(texto) {
  const negrita = s => s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const vineta = /^\s*(?:[-•*]|\d+[.)])\s+/;
  return esc(texto).split(/\n{2,}/).map(bloque => {
    const lineas = bloque.split('\n');
    if (lineas.every(l => vineta.test(l))) {
      const tag = /^\s*\d/.test(lineas[0]) ? 'ol' : 'ul';
      return `<${tag}>${lineas.map(l => `<li>${negrita(l.replace(vineta, ''))}</li>`).join('')}</${tag}>`;
    }
    return `<p>${negrita(lineas.join('<br>'))}</p>`;
  }).join('');
}
