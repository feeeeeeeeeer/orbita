// Enlaces de vídeos y webs de recetas: reproductor embebido, detección de duplicados y compartir.

const TIKTOK = /tiktok\.com\/.*\/video\/(\d+)/;
const YOUTUBE = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})/;
const INSTAGRAM = /instagram\.com\/(?:reels?|p)\/([\w-]+)/;

// Convierte el enlace de un vídeo en la URL de su reproductor embebido.
export function videoEmbed(url) {
  if (!url) return null;
  let m;
  if ((m = url.match(TIKTOK))) return { src: `https://www.tiktok.com/player/v1/${m[1]}?description=0&music_info=0`, red: 'TikTok', vertical: true };
  if ((m = url.match(YOUTUBE))) return { src: `https://www.youtube-nocookie.com/embed/${m[1]}`, red: 'YouTube', vertical: url.includes('/shorts/') };
  if ((m = url.match(INSTAGRAM))) return { src: `https://www.instagram.com/reel/${m[1]}/embed`, red: 'Instagram', vertical: true };
  return null;
}

// Clave para saber si dos enlaces son la misma receta aunque cambien los adornos: los vídeos
// por su id (un reel y un post de Instagram comparten id) y el resto sin www., ?utm… ni barra final.
export function claveEnlace(url) {
  let u, m;
  try { u = new URL(url); } catch { return url; }
  if ((m = url.match(TIKTOK))) return `tiktok/${m[1]}`;
  if ((m = url.match(YOUTUBE))) return `youtube/${m[1]}`;
  if ((m = url.match(INSTAGRAM))) return `instagram/${m[1]}`;
  return (u.hostname.toLowerCase().replace(/^(www|m)\./, '') + u.pathname).replace(/\/+$/, '');
}

// "Mira esta receta 😍 https://vm.tiktok.com/xyz/" → "https://vm.tiktok.com/xyz/"
export const primerEnlace = texto => texto?.match(/https?:\/\/\S+/)?.[0] ?? '';
