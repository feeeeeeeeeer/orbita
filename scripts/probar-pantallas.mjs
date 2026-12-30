// Prueba de pantallas: abre Órbita en Chrome, entra con una cuenta y recorre cada página.
// Falla si alguna da un error de JavaScript o un aviso de error en pantalla. Solo mira: no apunta nada.
//
//   npm run dev                       (en otra terminal)
//   ORBITA_EMAIL=… ORBITA_PASSWORD=… npm run test:pantallas
//
// Sin correo ni contraseña, solo comprueba que la app carga (la pantalla de entrar, con todos sus módulos).
// Mejor con una cuenta de prueba (Supabase → Authentication → Add user, y añádela a ALLOWED_EMAILS).
// Usa el Chrome que ya tienes instalado; si no, `npx playwright install chromium` y quita `channel`.
import { chromium } from 'playwright';

const URL_BASE = process.env.ORBITA_URL || 'http://localhost:3000';
const { ORBITA_EMAIL, ORBITA_PASSWORD } = process.env;
const PAGINAS = ['#/', '#/dinero', '#/dinero?v=movimientos', '#/dinero?v=cuentas', '#/dinero?v=importar', '#/dia', '#/salud',
  '#/revision', '#/cocina', '#/explorar', '#/semana', '#/lista', '#/nueva', '#/jarvis'];

const navegador = await chromium.launch({ channel: process.env.ORBITA_CHROME ?? 'chrome' });
const pagina = await navegador.newPage();
const fallos = [];
let donde = 'inicio';
pagina.on('pageerror', err => fallos.push(`${donde}: ${err.message}`));
pagina.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) fallos.push(`${donde}: ${m.text()}`); });

// Un aviso (toast) que empieza por «No se ha podido…» también es un fallo, aunque no rompa nada.
const avisoDeError = async () => (await pagina.locator('#toast.toast--on').allInnerTexts().catch(() => [])).find(t => /^No se ha podido|^No he podido|^Error/i.test(t));

try {
  await pagina.goto(URL_BASE, { waitUntil: 'networkidle' });
  if (ORBITA_EMAIL && ORBITA_PASSWORD) {
    await pagina.fill('#fEntrar [name=email]', ORBITA_EMAIL);
    await pagina.fill('#fEntrar [name=password]', ORBITA_PASSWORD);
    await pagina.click('#fEntrar [type=submit]');
    await pagina.waitForSelector('#fEntrar', { state: 'detached', timeout: 15000 });
    for (const p of PAGINAS) {
      donde = p;
      await pagina.goto(`${URL_BASE}/${p}`, { waitUntil: 'networkidle' });
      await pagina.waitForTimeout(400);
      const aviso = await avisoDeError();
      if (aviso) fallos.push(`${p}: ${aviso}`);
      console.log(`${fallos.some(f => f.startsWith(`${p}:`)) ? '✗' : '✓'} ${p}`);
    }
    donde = 'buscador';
    await pagina.keyboard.press(process.platform === 'darwin' ? 'Meta+K' : 'Control+K');
    await pagina.waitForSelector('dialog.buscador[open]', { timeout: 3000 }).catch(() => fallos.push('buscador: Ctrl/⌘ + K no abre la búsqueda'));
    console.log(`${fallos.some(f => f.startsWith('buscador')) ? '✗' : '✓'} búsqueda global`);
  } else {
    await pagina.waitForSelector('#fEntrar', { timeout: 10000 });
    console.log('✓ la app carga (sin ORBITA_EMAIL y ORBITA_PASSWORD no entro a las páginas)');
  }
} catch (err) {
  fallos.push(`${donde}: ${err.message.split('\n')[0]}`);
} finally {
  await navegador.close();
}

if (fallos.length) {
  console.error(`\n${fallos.length} fallo(s):\n${fallos.map(f => `  · ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('\nTodo bien.');
