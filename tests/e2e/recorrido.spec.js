// @ts-check
/*
 * Pruebas e2e de Paso a Paso (viewport de un Pixel 7).
 * PRINCIPIO: un toque en AYUDA = UNA captura = UNA ayuda. Nada automático.
 * La IA se simula reemplazando window.fetch (nunca hay llamadas reales a la IA).
 */
const { test, expect, devices } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');
const URL_APP = 'file://' + path.join(RAIZ, 'index.html');
const URL_IA = 'https://ia.prueba.local/ayuda';

/** Servidor local mínimo (para lo que file:// no permite: service worker, leer guion.json, canvas). */
async function levantarServidor() {
  const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
  const servidor = http.createServer((pedido, respuesta) => {
    const ruta = decodeURIComponent(new URL(pedido.url, 'http://x').pathname);
    const archivo = path.join(RAIZ, ruta === '/' ? 'index.html' : ruta);
    if (!archivo.startsWith(RAIZ) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
      respuesta.writeHead(404);
      respuesta.end();
      return;
    }
    respuesta.writeHead(200, { 'Content-Type': tipos[path.extname(archivo)] || 'application/octet-stream' });
    fs.createReadStream(archivo).pipe(respuesta);
  });
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo));
  return { base: `http://127.0.0.1:${servidor.address().port}/`, cerrar: () => servidor.close() };
}
const TOTAL_PASOS = 10;

test.use({ ...devices['Pixel 7'] });

/* ---------- IA simulada ---------- */

/**
 * Configura la app con un servidor de IA falso. modo:
 *  - 'sin-ia'   → sin URL (respaldo local siempre)
 *  - 'lenta'    → la IA tarda 8 s (debe usarse el respaldo a los 6 s)
 *  - 'responde' → responde window.__respuestaIA (objeto, o función que recibe la consulta);
 *                 si no hay respuesta, contesta con un error (→ respaldo local)
 * Cada llamada queda en window.__llamadasIA con el cuerpo enviado.
 */
async function prepararIA(page, modo, vigenciaInstruccionMs = 15000) {
  await page.addInitScript(({ modo, urlIA, vigenciaInstruccionMs }) => {
    window.PASO_CONFIG = { urlIA: modo === 'sin-ia' ? '' : urlIA, tiempoMaximoMs: 6000, vigenciaInstruccionMs };
    window.__llamadasIA = [];
    window.__respuestaIA = null;
    window.__vibraciones = [];
    navigator.vibrate = (patron) => { window.__vibraciones.push(patron); return true; };
    const fetchReal = window.fetch.bind(window);
    window.fetch = (url, opciones = {}) => {
      if (String(url) !== urlIA) return fetchReal(url, opciones);
      const consulta = JSON.parse(opciones.body);
      window.__llamadasIA.push(consulta);
      if (modo === 'lenta') {
        return new Promise((resolver, rechazar) => {
          const reloj = setTimeout(() => resolver(new Response('{}')), 8000);
          opciones.signal.addEventListener('abort', () => { clearTimeout(reloj); rechazar(new DOMException('abortado', 'AbortError')); });
        });
      }
      const fuente = window.__respuestaIA;
      const datos = typeof fuente === 'function' ? fuente(consulta) : fuente;
      return Promise.resolve(datos ? new Response(JSON.stringify(datos), { status: 200 }) : new Response('{}', { status: 502 }));
    };
  }, { modo, urlIA: URL_IA, vigenciaInstruccionMs });
}

/* ---------- Ayudantes ---------- */

async function completarIncorporacion(page) {
  await page.getByRole('button', { name: /Activar Famili-IA/ }).click();
  await page.getByRole('button', { name: 'Está bien' }).click();
}

async function abrirTelefono(page, entrarATienda) {
  await page.goto(URL_APP);
  await completarIncorporacion(page);
  if (entrarATienda) await page.locator('#app-tiendafacil').click();
}

/** Toca AYUDA (el botón en la tienda o el ícono "Pedir ayuda" en el inicio). */
async function tocarAyuda(page) {
  const boton = page.locator('#btn-ayuda');
  if (await boton.isVisible()) await boton.click();
  else await page.locator('#app-pasoapaso').click();
}

/** Primer toque: "¿Qué necesitas?" → "Quiero comprar algo" → "Zapatillas". */
async function pedirAyudaPorPrimeraVez(page) {
  await tocarAyuda(page);
  await expect(page.locator('#tarjeta-texto')).toHaveText('¿Qué necesitas?');
  await page.getByRole('button', { name: 'Quiero comprar algo' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('¿Qué quieres comprar?');
  await page.getByRole('button', { name: 'Zapatillas', exact: true }).click();
}

/** La burbuja (con sus botones) no tapa ningún texto ni elemento visible, y hay exactamente una. */
async function verificarBurbujaLimpia(page) {
  await expect(page.locator('.globo-asistente')).toHaveCount(1);
  const choques = await page.evaluate(() => {
    const burbuja = document.querySelector('#tarjeta').getBoundingClientRect();
    const zona = document.querySelector('#pagina').getBoundingClientRect();
    const cruzan = (a, b) => a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;
    const recortar = (r) => ({
      top: Math.max(r.top, zona.top), bottom: Math.min(r.bottom, zona.bottom),
      left: Math.max(r.left, zona.left), right: Math.min(r.right, zona.right)
    });
    const encontrados = [];
    document.querySelectorAll('#pagina button, #pagina input, #pagina a, #pagina svg').forEach((el) => {
      const r = recortar(el.getBoundingClientRect());
      if (r.bottom > r.top && cruzan(r, burbuja) && !el.closest('.sr-only')) encontrados.push(el.textContent.trim() || el.tagName);
    });
    const recorrido = document.createTreeWalker(document.querySelector('#pagina'), NodeFilter.SHOW_TEXT);
    const rango = document.createRange();
    for (let n = recorrido.nextNode(); n; n = recorrido.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('.sr-only')) continue;
      rango.selectNodeContents(n);
      for (const r of Array.from(rango.getClientRects()).map(recortar)) {
        if (r.bottom > r.top && cruzan(r, burbuja)) { encontrados.push(n.textContent.trim()); break; }
      }
    }
    return encontrados;
  });
  expect(choques, 'la burbuja tapa contenido de la tienda').toEqual([]);
}

/** Después de tocar AYUDA: instrucción del paso N junto al elemento, sin tapar nada. */
async function esperarInstruccion(page, numero, selector) {
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso ${numero} de ${TOTAL_PASOS}`);
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', selector);
  await verificarBurbujaLimpia(page);
}

/** Toque correcto: la burbuja se despide con "Si necesitas más ayuda, toca AYUDA". */
async function tocarCorrecto(page, localizador) {
  await localizador.click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Si necesitas más ayuda, toca AYUDA.');
  await expect(page.locator('#spotlight')).toBeHidden();
}

async function abrirMetricas(page) {
  if (await page.locator('#btn-ajustes').isVisible()) {
    await page.locator('#btn-ajustes').click();
    await page.locator('#btn-metricas').click();
  } else {
    // Modo tienda real: sin barra de abajo; el menú discreto se abre con un toque largo en la esquina
    await mantenerEsquina(page);
    await page.locator('#menu-metricas').click();
  }
  await expect(page.getByRole('dialog', { name: 'Métricas de la demo' })).toBeVisible();
}

async function capturas(page) {
  await abrirMetricas(page);
  const texto = await page.locator('#metricas-resumen').textContent();
  await page.locator('#btn-metricas-cerrar').click();
  const [, tomadas, borradas, guardadas] = texto.match(/guardadas(\d+) \/ (\d+) \/ (\d+)/);
  return { tomadas: Number(tomadas), borradas: Number(borradas), guardadas: Number(guardadas) };
}

/** Toque largo de 2 s en la esquina superior izquierda (menú discreto del modo tienda real). */
async function mantenerEsquina(page) {
  const esquina = await page.locator('#esquina-secreta').boundingBox();
  await page.mouse.move(esquina.x + 20, esquina.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(2200);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Menú de la demo' })).toBeVisible();
}

/** Sin AYUDA no debe existir ninguna burbuja, alerta ni resaltado. */
async function verificarSilencio(page) {
  await expect(page.locator('.globo-asistente')).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.locator('#spotlight')).toBeHidden();
}

/** Sin asistente: compra hasta la pantalla de pago (el mensaje falso queda a la vista). */
async function comprarHastaElPago(page) {
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await page.locator('#tf-resultados button').first().click();
  await page.getByRole('button', { name: '37', exact: true }).click();
  await page.locator('#tf-agregar').click();
  await page.locator('#tf-carrito').click();
  await page.locator('#tf-pagar').click();
}

/** Respuesta de la IA simulada que apunta al elemento de la lista con ese texto. */
function respuestaPara(texto, extra) {
  return `(consulta) => ({ elementoId: (consulta.elementos.find((e) => e.texto === ${JSON.stringify(texto)}) || {}).id, ...${JSON.stringify(extra)} })`;
}

/* ---------- Pruebas ---------- */

test('0. Incorporación en 2 toques, con un único permiso y sin contraseña ni correo', async ({ page }) => {
  await prepararIA(page, 'sin-ia');
  await page.goto(URL_APP);
  const camposProhibidos = 'input[type="password"], input[type="email"], input[autocomplete*="password"], input[autocomplete="email"]';
  await expect(page.locator('.chat-burbuja')).toContainText('Abuela, te mando tu ayudante para comprar por internet');
  await expect(page.locator(`#incorporacion ${camposProhibidos}`)).toHaveCount(0);
  await page.getByRole('button', { name: /Activar Famili-IA/ }).click();
  await expect(page.locator('#inc-permiso')).toHaveText(/Para ayudarte, miraré tu pantalla solo cuando toques AYUDA\. La borro al tiro y nunca miro tu banco\./);
  await expect(page.locator('#incorporacion input')).toHaveCount(0);
  await page.getByRole('button', { name: 'Está bien' }).click();
  await expect(page.locator('#incorporacion')).toBeHidden();
  await expect(page.locator('.icono-app')).toHaveText(['Pedir ayuda', 'TiendaFácil', 'Tienda real (prueba)']);
  await expect(page.locator('.chat-contacto')).toHaveText('Sofía (tu nieta)');
  await expect(page.locator('#btn-ayuda')).toBeHidden();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Hola, soy Famili-IA. Si no sabes qué hacer, toca Pedir ayuda.');
});

test('1. Sin tocar AYUDA no aparece ninguna burbuja ni alerta en todo el recorrido', async ({ page }) => {
  await prepararIA(page, 'responde');
  await abrirTelefono(page, true);
  await page.evaluate(() => {
    window.__habla = 0;
    const original = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = (frase) => { window.__habla++; return original(frase); };
  });
  await verificarSilencio(page);
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await verificarSilencio(page);
  await page.locator('#tf-resultados button').first().click();
  await page.locator('#tf-agregar').click(); // incluso un "error" no despierta al asistente
  await verificarSilencio(page);
  await page.getByRole('button', { name: '38', exact: true }).click();
  await page.locator('#tf-agregar').click();
  await page.locator('#tf-carrito').click();
  await page.locator('#tf-pagar').click();
  await expect(page.locator('#tf-oferta')).toBeVisible(); // el mensaje falso está, pero el escudo NO aparece solo
  await verificarSilencio(page);
  await page.getByRole('button', { name: 'Transferir ahora' }).click(); // tocarlo tampoco despierta al asistente
  await verificarSilencio(page);
  await page.locator('#tf-pagar-banco').click();
  await verificarSilencio(page); // en la pasarela tampoco aparece nada
  await page.getByRole('button', { name: /Autorizar pago/ }).click();
  await verificarSilencio(page); // ni se reactiva al volver
  await page.locator('#tf-confirmar').click();
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/compra-exitosa');
  await verificarSilencio(page);
  expect(await page.evaluate(() => window.__habla)).toBe(0);
  expect(await page.evaluate(() => window.__llamadasIA.length)).toBe(0);
  expect((await capturas(page)).tomadas).toBe(0);
});

test('2. Recorrido completo pidiendo AYUDA en cada paso (respaldo local), con error de talla', async ({ page }) => {
  await prepararIA(page, 'sin-ia');
  await abrirTelefono(page, false);
  await pedirAyudaPorPrimeraVez(page);
  await esperarInstruccion(page, 1, '#app-tiendafacil');
  await expect(page.locator('#globo-persona')).toHaveText('Zapatillas');
  await tocarCorrecto(page, page.locator('#app-tiendafacil'));

  // El asistente NO avanza solo: no resalta nada nuevo; hay que volver a tocar AYUDA
  await page.waitForTimeout(1200);
  await expect(page.locator('#spotlight')).toBeHidden();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Si necesitas más ayuda, toca AYUDA.');
  await tocarAyuda(page);
  await esperarInstruccion(page, 2, '#tf-form-busqueda'); // recuerda el objetivo: no vuelve a preguntar
  await tocarCorrecto(page, page.locator('#tf-buscar'));
  await page.locator('#tf-buscar').fill('zapatillas');

  await tocarAyuda(page);
  await esperarInstruccion(page, 3, '#tf-form-busqueda');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Escribe zapatillas y luego toca el botón Buscar.');
  await tocarCorrecto(page, page.locator('#tf-form-busqueda').getByRole('button', { name: 'Buscar' }));

  await tocarAyuda(page);
  await esperarInstruccion(page, 4, '#tf-resultados');
  await tocarCorrecto(page, page.locator('#tf-resultados button').first());

  // Talla: error demostrativo
  await tocarAyuda(page);
  await esperarInstruccion(page, 5, '#tf-tallas');
  await expect(page.locator('#tf-agregar')).toBeVisible();
  await page.locator('#tf-agregar').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Esa no era. Toca AYUDA y lo vemos de nuevo.');
  await expect(page.locator('#tf-carrito')).toHaveAccessibleName('Carrito, 0 productos'); // el toque equivocado no se aplicó
  expect(await page.evaluate(() => window.__vibraciones)).toEqual([80]);
  await tocarAyuda(page);
  await esperarInstruccion(page, 5, '#tf-tallas');
  await tocarCorrecto(page, page.getByRole('button', { name: '38', exact: true }));

  await tocarAyuda(page);
  await esperarInstruccion(page, 6, '#tf-agregar');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón morado, Agregar al carrito.');
  await tocarCorrecto(page, page.locator('#tf-agregar'));

  await tocarAyuda(page);
  await esperarInstruccion(page, 7, '#tf-carrito');
  await tocarCorrecto(page, page.locator('#tf-carrito'));

  await tocarAyuda(page);
  await esperarInstruccion(page, 8, '#tf-pagar');
  await tocarCorrecto(page, page.locator('#tf-pagar'));

  // Escudo: solo porque la persona tocó AYUDA en la pantalla con el mensaje falso (antes, no aparece)
  await expect(page.locator('#tf-oferta')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await tocarAyuda(page);
  const escudo = page.getByRole('alertdialog');
  await expect(escudo).toBeVisible();
  await expect(escudo).toContainText('Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.');
  await expect(escudo.locator('li')).toHaveText(['No transfieras fuera de la tienda.', 'No entregues claves.', 'Si dudas, llama a un familiar.']);
  await page.getByRole('button', { name: 'Transferir ahora' }).click();
  await expect(page.locator('#escudo-bloqueo')).toContainText('Ese mensaje es falso');
  await page.getByRole('button', { name: 'Entendido, cerrar el mensaje falso' }).click();
  await expect(page.locator('#tf-oferta')).toHaveCount(0);

  await tocarAyuda(page);
  await esperarInstruccion(page, 9, '#tf-pagar-banco');
  await expect(page.locator('#tarjeta-privacidad')).toContainText('Oculté 4 datos privados');
  await tocarCorrecto(page, page.locator('#tf-pagar-banco'));

  // Pasarela: AYUDA no captura ni llama a la IA
  await expect(page.locator('#btn-ayuda')).toHaveText(/EN PAUSA/);
  await tocarAyuda(page);
  await expect(page.locator('#globo-alerta-titulo')).toHaveText(/⚠\s*Cuidado/);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  await page.getByRole('button', { name: /Autorizar pago/ }).click();
  await verificarSilencio(page); // sin reactivación automática

  await tocarAyuda(page);
  await esperarInstruccion(page, 10, '#tf-confirmar');
  await tocarCorrecto(page, page.locator('#tf-confirmar'));
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/compra-exitosa');
  await tocarAyuda(page);
  await expect(page.locator('#tarjeta-texto')).toHaveText('¡Lo lograste! Hiciste la compra por tu cuenta.');
  await verificarBurbujaLimpia(page);

  // La burbuja final no tapa el número de pedido ni el pie de la tienda: ambos se ven dentro de la app
  const seVeEnLaApp = (selector) => page.evaluate((sel) => {
    const zona = document.querySelector('#pagina').getBoundingClientRect();
    const r = document.querySelector(sel).getBoundingClientRect();
    return r.top >= zona.top - 1 && r.bottom <= zona.bottom + 1;
  }, selector);
  expect(await seVeEnLaApp('.tf-cuerpo p')).toBe(true);
  expect(await seVeEnLaApp('.tf-pie')).toBe(true);

  await abrirMetricas(page);
  const panel = page.locator('#metricas');
  await expect(panel).toContainText('Compras terminadas1');
  await expect(panel).toContainText('Alertas de estafa detectadas1');
  await expect(panel).toContainText('Veces que pidió ayuda14');
  await expect(panel).toContainText('elegirTalla: 1');
  await expect(page.locator('#metricas-resumen')).toContainText('Tarjeta: ••••');
  await expect(page.locator('#vista-ia')).toBeHidden(); // el JSON va detrás de "Ver detalle técnico"
  await page.getByRole('button', { name: 'Ver detalle técnico' }).click();
  await expect(page.locator('#vista-ia')).toBeVisible();
});

test('3. Cada toque de AYUDA toma exactamente una captura y la borra; nunca se guarda', async ({ page }) => {
  await prepararIA(page, 'sin-ia');
  await abrirTelefono(page, true);
  await pedirAyudaPorPrimeraVez(page); // la pregunta no captura; la ayuda sí (una)
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso 2 de ${TOTAL_PASOS}`);
  let c = await capturas(page);
  expect([c.tomadas, c.borradas, c.guardadas]).toEqual([1, 1, 0]);
  await tocarAyuda(page);
  await expect(page.locator('#mirando')).toBeVisible(); // "Mirando…" junto al botón
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso 2 de ${TOTAL_PASOS}`);
  await expect(page.locator('#mirando')).toBeHidden();
  c = await capturas(page);
  expect([c.tomadas, c.borradas, c.guardadas]).toEqual([2, 2, 0]);
  // Nada en localStorage ni en IndexedDB
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(await page.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).length : 0))).toBe(0);
});

test('4. Con IA: se envía la captura JPEG sin datos sensibles y la instrucción va junto al elemento elegido', async ({ page }) => {
  await prepararIA(page, 'responde');
  await abrirTelefono(page, true);
  await comprarHastaElPago(page);
  await pedirAyudaPorPrimeraVez(page); // la IA no responde → respaldo local detecta la estafa
  await page.getByRole('button', { name: 'Entendido, cerrar el mensaje falso' }).click();
  await page.locator('#tf-pagar-banco').scrollIntoViewIfNeeded(); // la IA solo elige entre lo que se ve
  await page.evaluate(`window.__respuestaIA = ${respuestaPara('Pagar con mi banco', {
    paso: 'pagarBanco', texto: 'Toca el botón morado de abajo, Pagar con mi banco.', confianza: 0.92, tipoMensaje: 'instruccion'
  })}`);
  await tocarAyuda(page);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón morado de abajo, Pagar con mi banco.');
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', '#tf-pagar-banco');
  await verificarBurbujaLimpia(page);
  const enviado = await page.evaluate(() => window.__llamadasIA.at(-1));
  expect(enviado.imagen.startsWith('/9j/')).toBe(true); // JPEG en base64
  expect(enviado.peticion).toBe('comprar');
  expect(enviado.objetivo).toBe('zapatillas');
  const lista = JSON.stringify(enviado.elementos);
  for (const secreto of ['4111', '11.111.111-1', 'ficticia123']) expect(lista).not.toContain(secreto);
  expect(lista).toContain('(dato oculto)');
  expect(enviado.elementos[0]).toEqual(expect.objectContaining({ id: expect.any(String), tipo: expect.any(String), x: expect.any(Number), ancho: expect.any(Number) }));
  const c = await capturas(page);
  expect(c.tomadas).toBe(c.borradas);
  await expect(page.locator('#franja')).toHaveText('Prototipo · datos ficticios · IA real');
  await abrirMetricas(page);
  await expect(page.locator('#metricas-resumen')).toContainText('Fuente de la última ayudaIA real');
});

test('5. El escudo aparece solo al tocar AYUDA en la pantalla con el mensaje falso (también si lo dice la IA)', async ({ page }) => {
  await prepararIA(page, 'responde');
  await abrirTelefono(page, true);
  await page.evaluate(() => { window.__respuestaIA = { paso: 'otro', texto: 'Cuidado, ese mensaje es falso.', elementoId: null, confianza: 0.9, tipoMensaje: 'alerta_estafa' }; });
  await comprarHastaElPago(page);
  await expect(page.locator('#tf-oferta')).toBeVisible();
  await page.waitForTimeout(1500);
  await verificarSilencio(page); // no aparece solo
  await tocarAyuda(page);
  await page.getByRole('button', { name: '¿Esto es seguro?' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  expect(await page.evaluate(() => window.__vibraciones)).toContainEqual([150, 100, 150]);
});

test('6. Si la IA tarda más de 6 segundos se usa el respaldo local sin que se note', async ({ page }) => {
  test.setTimeout(30000);
  await prepararIA(page, 'lenta');
  await abrirTelefono(page, true);
  await tocarAyuda(page);
  await page.getByRole('button', { name: 'Quiero comprar algo' }).click();
  const inicio = Date.now();
  await page.getByRole('button', { name: 'Zapatillas', exact: true }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la caja de búsqueda, arriba al centro.', { timeout: 9000 });
  const demora = Date.now() - inicio;
  expect(demora).toBeGreaterThan(5500);
  expect(demora).toBeLessThan(8000);
  expect(await page.evaluate(() => window.__llamadasIA.length)).toBe(1);
  await expect(page.locator('#franja')).toHaveText('Prototipo · datos ficticios · IA de respaldo');
  await abrirMetricas(page);
  await expect(page.locator('#metricas-resumen')).toContainText('Fuente de la última ayudarespaldo');
});

test('7. En la pasarela de pago nunca se captura ni se llama a la IA', async ({ page }) => {
  await prepararIA(page, 'responde');
  await abrirTelefono(page, true);
  await comprarHastaElPago(page);
  await page.locator('#tf-pagar-banco').click();
  await expect(page.locator('#url')).toHaveValue(/pasarela-ficticia\.cl/);
  await tocarAyuda(page);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  await tocarAyuda(page);
  await expect(page.locator('#mirando')).toBeHidden();
  const c = await capturas(page);
  expect(c.tomadas).toBe(0);
  expect(await page.evaluate(() => window.__llamadasIA.length)).toBe(0);
});

test('8. "¿Esto es seguro?" responde en una frase; con poca confianza ofrece llamar a un familiar', async ({ page }) => {
  await prepararIA(page, 'responde');
  await abrirTelefono(page, true);
  await page.evaluate(() => { window.__respuestaIA = { paso: 'otro', texto: 'Sí, es seguro: esta página es de la tienda.', elementoId: null, confianza: 0.9, tipoMensaje: 'respuesta_seguridad' }; });
  await tocarAyuda(page);
  await page.getByRole('button', { name: '¿Esto es seguro?' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Sí, es seguro: esta página es de la tienda.');
  await expect(page.locator('#globo-persona')).toHaveText('¿Esto es seguro?');
  await page.evaluate(`window.__respuestaIA = ${respuestaPara('Buscar', { paso: 'buscar', texto: 'Creo que es arriba.', confianza: 0.4, tipoMensaje: 'instruccion' })}`);
  await tocarAyuda(page);
  await page.getByRole('button', { name: 'No sé qué hacer aquí' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('No estoy seguro. ¿Quieres llamar a un familiar?');
  await page.getByRole('button', { name: /Llamar a un familiar/ }).click();
  await expect(page.locator('#tarjeta-aviso')).toContainText('simulada');
});

test('9. Errores calmados: no se ve (Mover por mí), página caída (recargar) y sin señal', async ({ page }) => {
  await prepararIA(page, 'sin-ia');
  await abrirTelefono(page, true);
  const sinTecnicismos = async () => {
    const texto = await page.locator('#tarjeta-texto').textContent();
    expect(texto).not.toMatch(/error|404|500|null|undefined|excepción|falló/i);
    await expect(page.locator('#globo')).not.toHaveClass(/globo-alerta/);
  };
  await abrirMetricas(page);
  await page.getByRole('button', { name: 'La IA no ve bien' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('No alcanzo a ver bien esa parte. Mueve la pantalla un poquito hacia arriba y la miramos de nuevo.');
  await sinTecnicismos();
  await page.getByRole('button', { name: 'Mover por mí' }).click();
  // "Mover por mí" es un toque de la persona: se vuelve a mirar y se da la instrucción
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la caja de búsqueda, arriba al centro.');

  await abrirMetricas(page);
  await page.getByRole('button', { name: 'Página caída' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('La página de la tienda se quedó pegada, pero quédate tranquila: tu dinero está a salvo. Toquemos la flechita redonda para recargar.');
  await sinTecnicismos();
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', '#tf-recargar');
  await verificarBurbujaLimpia(page);
  await tocarCorrecto(page, page.getByRole('button', { name: /Recargar/ }));
  await expect(page.locator('#tf-buscar')).toBeVisible();

  await abrirMetricas(page);
  await page.getByRole('button', { name: 'Sin señal' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Se me fue la señal un segundo. No te preocupes, dame un momento y lo intentamos otra vez.');
  await sinTecnicismos();
});

test('10. Compartir captura: se analiza al pedirlo, marca dónde tocar y se borra al cerrar', async ({ page }) => {
  await prepararIA(page, 'responde');
  await page.goto(URL_APP);
  await page.evaluate(() => {
    window.__respuestaIA = { paso: 'agregar', texto: 'Toca el botón verde de abajo.', elementoId: null, confianza: 0.9, tipoMensaje: 'instruccion', caja: { x: 0.1, y: 0.7, ancho: 0.5, alto: 0.1 } };
  });
  await page.evaluate(async () => {
    const lienzo = document.createElement('canvas');
    lienzo.width = 400; lienzo.height = 800;
    const ctx = lienzo.getContext('2d'); ctx.fillStyle = '#15803D'; ctx.fillRect(40, 560, 200, 80);
    const archivo = await new Promise((r) => lienzo.toBlob((b) => r(new File([b], 'captura.png', { type: 'image/png' })), 'image/png'));
    window.PasoAPaso.recibirCapturaCompartida(archivo);
  });
  await expect(page.locator('#compartido')).toBeVisible();
  await expect(page.locator('#compartido-texto')).toHaveText('¿Qué necesitas?');
  await page.locator('#compartido').getByRole('button', { name: 'No sé qué hacer aquí' }).click();
  await expect(page.locator('#compartido-texto')).toHaveText('Toca el botón verde de abajo. Ahora vuelve a tu tienda y toca donde te marqué.');
  await expect(page.locator('#compartido-marca')).toBeVisible();
  const enviado = await page.evaluate(() => window.__llamadasIA.at(-1));
  expect(enviado.modo).toBe('compartida');
  expect(enviado.elementos).toEqual([]);
  expect(enviado.imagen.startsWith('/9j/')).toBe(true);
  await page.getByRole('button', { name: 'Cerrar y borrar la captura' }).click();
  await expect(page.locator('#compartido')).toBeHidden();
  expect(await page.locator('#compartido-imagen').getAttribute('src')).toBeNull();
});

test('11. Botón AYUDA: 64–72px, no tapa precios ni botones y cambia de lado desde Ajustes', async ({ page }) => {
  await prepararIA(page, 'sin-ia');
  await abrirTelefono(page, true);
  const circulo = await page.locator('.btn-ayuda-circulo').boundingBox();
  expect(circulo.width).toBeGreaterThanOrEqual(64);
  expect(circulo.width).toBeLessThanOrEqual(72);
  await expect(page.locator('#btn-ayuda-texto')).toHaveText('AYUDA');
  const pantalla = await page.locator('#contenido').boundingBox();
  await page.locator('#btn-ajustes').click();
  await page.getByRole('button', { name: 'Botón a la izquierda' }).click();
  await page.locator('#btn-ajustes-cerrar').click();
  await expect.poll(async () => {
    const b = await page.locator('#btn-ayuda').boundingBox();
    return b.x + b.width / 2 < pantalla.x + pantalla.width / 2;
  }).toBe(true);
  const noTapa = async () => {
    const choques = await page.evaluate(() => {
      const a = document.querySelector('#btn-ayuda').getBoundingClientRect();
      const zona = document.querySelector('#pagina').getBoundingClientRect();
      return Array.from(document.querySelectorAll('#pagina button, #pagina .precio, #pagina .precio-grande')).filter((el) => {
        const r = el.getBoundingClientRect();
        const top = Math.max(r.top, zona.top);
        const bottom = Math.min(r.bottom, zona.bottom);
        return bottom > top && r.left < a.right && a.left < r.right && top < a.bottom && a.top < bottom;
      }).map((el) => el.textContent.trim());
    });
    expect(choques).toEqual([]);
  };
  await noTapa();
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await noTapa();
  await page.locator('#tf-resultados button').first().click();
  await noTapa();
});

test('12. Accesibilidad: botones con nombre y de al menos 56px, nombres de apps completos, A++', async ({ page }) => {
  await prepararIA(page, 'sin-ia');
  await abrirTelefono(page, false);
  const revisarBotones = () => page.evaluate(() => {
    const nombre = (b) => (b.getAttribute('aria-label') || b.textContent || '').trim();
    return Array.from(document.querySelectorAll('button'))
      .filter((b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden')
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ b, r }) => !nombre(b) || r.width < 56 || r.height < 56)
      .map(({ b, r }) => `${nombre(b) || '(sin nombre)'} ${Math.round(r.width)}x${Math.round(r.height)}`);
  });
  expect(await revisarBotones()).toEqual([]);
  const nombresMal = await page.evaluate(() => Array.from(document.querySelectorAll('.icono-app span')).filter((n) => {
    const boton = n.closest('button');
    return n.scrollWidth > n.clientWidth + 1 || boton.scrollWidth > boton.clientWidth + 1;
  }).map((n) => n.textContent));
  expect(nombresMal).toEqual([]);
  await page.locator('#app-tiendafacil').click();
  await pedirAyudaPorPrimeraVez(page);
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso 2 de ${TOTAL_PASOS}`);
  expect(await revisarBotones()).toEqual([]);
  await expect(page.locator('#tarjeta')).toHaveAttribute('aria-live', 'polite');
  await page.locator('#btn-ajustes').click();
  expect(await revisarBotones()).toEqual([]);
  await page.getByRole('button', { name: 'Texto muy grande' }).click();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('28px');
  const anchos = await page.evaluate(() => [document.querySelector('#telefono').getBoundingClientRect().width, window.innerWidth]);
  expect(anchos[0]).toBe(anchos[1]);
});

test('13. PWA: manifest con share_target, instalable y funciona sin internet', async ({ page, context }) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(RAIZ, 'manifest.json'), 'utf8'));
  expect(manifest).toMatchObject({
    name: 'Famili-IA · Paso a Paso', short_name: 'Famili-IA', display: 'standalone', orientation: 'portrait',
    theme_color: '#1D4ED8', background_color: '#FAF7F0', start_url: './'
  });
  expect(manifest.share_target).toMatchObject({ method: 'POST', enctype: 'multipart/form-data' });
  expect(manifest.share_target.params.files[0].accept).toContain('image/*');
  const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
  const servidor = http.createServer((pedido, respuesta) => {
    const ruta = decodeURIComponent(new URL(pedido.url, 'http://x').pathname);
    const archivo = path.join(RAIZ, ruta === '/' ? 'index.html' : ruta);
    if (!archivo.startsWith(RAIZ) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
      respuesta.writeHead(404);
      respuesta.end();
      return;
    }
    respuesta.writeHead(200, { 'Content-Type': tipos[path.extname(archivo)] || 'application/octet-stream' });
    fs.createReadStream(archivo).pipe(respuesta);
  });
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo));
  const base = `http://127.0.0.1:${servidor.address().port}/`;
  try {
    await page.goto(base);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await completarIncorporacion(page);
    await page.locator('#app-tiendafacil').click();
    // Sin internet, AYUDA funciona igual con el respaldo local
    await pedirAyudaPorPrimeraVez(page);
    await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la caja de búsqueda, arriba al centro.');
  } finally {
    await context.setOffline(false);
    servidor.close();
  }
});

test('14. "Esa no era" solo con una instrucción vigente, sobre un elemento interactivo y una sola vez', async ({ page }) => {
  await prepararIA(page, 'sin-ia', 800);
  await abrirTelefono(page, true);
  await pedirAyudaPorPrimeraVez(page);
  await esperarInstruccion(page, 2, '#tf-form-busqueda');
  // Tocar texto o espacio vacío no cuenta
  await page.getByText('Ofertas de la semana en calzado cómodo.').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la caja de búsqueda, arriba al centro.');
  // Primer toque equivocado: avisa una vez
  await page.locator('#tf-carrito').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Esa no era. Toca AYUDA y lo vemos de nuevo.');
  // Segundo toque: ya no hay instrucción activa, la persona sigue sola y no se repite el aviso
  await page.locator('#tf-carrito').click();
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/carrito');
  // Instrucción vieja (más de la vigencia): un toque equivocado no dice nada
  await page.locator('.tf-logo').click();
  await tocarAyuda(page);
  await esperarInstruccion(page, 2, '#tf-form-busqueda');
  await page.waitForTimeout(1000);
  await page.locator('#tf-carrito').click();
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/carrito');
  await expect(page.locator('#tarjeta-texto')).not.toHaveText(/Esa no era/);
});

test('15. Franja dinámica: "IA de respaldo" sin servidor y "IA real" cuando responde el Worker', async ({ page }) => {
  await prepararIA(page, 'responde');
  await abrirTelefono(page, true);
  await pedirAyudaPorPrimeraVez(page); // la IA "falla" → respaldo
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso 2 de ${TOTAL_PASOS}`);
  await expect(page.locator('#franja')).toHaveText('Prototipo · datos ficticios · IA de respaldo');
  await page.evaluate(`window.__respuestaIA = ${respuestaPara('Buscar productos', { paso: 'buscar', texto: 'Toca la caja blanca de arriba.', confianza: 0.9, tipoMensaje: 'instruccion' })}`);
  await tocarAyuda(page);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la caja blanca de arriba.');
  await expect(page.locator('#franja')).toHaveText('Prototipo · datos ficticios · IA real');
  await expect(page.getByRole('button', { name: 'Cambiar lo que busco' })).toBeVisible();
});

test('16. Scroll: el objetivo y el título quedan a la vista; Métricas no queda cortado arriba', async ({ page }) => {
  await prepararIA(page, 'sin-ia');
  await abrirTelefono(page, true);
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await page.locator('#tf-resultados button').first().click();
  await page.getByRole('button', { name: '38', exact: true }).click();
  await pedirAyudaPorPrimeraVez(page);
  await esperarInstruccion(page, 6, '#tf-agregar');
  await tocarAyuda(page); // un toque normal (sin la respuesta de la persona)
  await esperarInstruccion(page, 6, '#tf-agregar');
  const dentro = async (selector) => page.evaluate((sel) => {
    const zona = document.querySelector('#pagina').getBoundingClientRect();
    const r = document.querySelector(sel).getBoundingClientRect();
    return r.top >= zona.top - 1 && r.bottom <= zona.bottom + 1;
  }, selector);
  expect(await dentro('#tf-agregar')).toBe(true);
  expect(await dentro('#pagina h1')).toBe(true);
  // Panel de métricas: abre arriba, con "Simular error" completo a la vista
  await page.getByRole('button', { name: 'Ocultar' }).click();
  await abrirMetricas(page);
  const visibleEnPanel = await page.evaluate(() => {
    const panel = document.querySelector('#metricas .panel-modal').getBoundingClientRect();
    const titulo = document.querySelector('#metricas-titulo').getBoundingClientRect();
    return titulo.top >= panel.top - 1;
  });
  expect(visibleEnPanel).toBe(true);
  for (const nombre of ['La IA no ve bien', 'Página caída', 'Sin señal']) {
    await expect(page.getByRole('button', { name: nombre })).toBeInViewport({ ratio: 1 });
  }
});

test('17. Tienda real (Mercado Libre): avanza con la caja de la IA, usa guion.json si la API falla y nunca envía el pago', async ({ page }) => {
  test.setTimeout(60000);
  await prepararIA(page, 'responde');
  const servidor = await levantarServidor();
  const guion = JSON.parse(fs.readFileSync(path.join(RAIZ, 'capturas-reales', 'guion.json'), 'utf8')).pasos;
  const imagenEs = (archivo) => expect(page.locator('#real-imagen')).toHaveAttribute('src', new RegExp(`${archivo.replace('.', '\\.')}$`));
  try {
    await page.goto(servidor.base);
    await completarIncorporacion(page);
    await page.locator('#app-real').click();
    await imagenEs('01-inicio.jpg');
    await expect(page.locator('#real-zona')).toBeHidden(); // sin AYUDA no hay nada tocable
    await expect(page.getByRole('alertdialog')).toHaveCount(0); // sin mensajes falsos en las capturas reales

    // 1) Con IA: la caja devuelta se resalta, se lee y se vuelve tocable
    await page.evaluate(() => {
      window.__respuestaIA = { paso: 'buscar', texto: 'Toca la barra blanca de arriba.', elementoId: null, confianza: 0.9, tipoMensaje: 'instruccion', caja: { x: 0.167, y: 0.056, ancho: 0.685, alto: 0.038 } };
    });
    await pedirAyudaPorPrimeraVez(page);
    await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la barra blanca de arriba.');
    await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', '#real-zona');
    const enviada = await page.evaluate(() => window.__llamadasIA.at(-1));
    expect(enviada.modo).toBe('captura-real');
    expect(enviada.elementos).toEqual([]);
    expect(enviada.imagen.startsWith('/9j/')).toBe(true);
    // Tocar fuera de la caja: "Esa no era", no avanza y la zona deja de ser tocable
    const caja = await page.locator('#real-imagen').boundingBox();
    await page.locator('#real-imagen').click({ position: { x: caja.width / 2, y: caja.height * 0.6 } });
    await expect(page.locator('#tarjeta-texto')).toHaveText('Esa no era. Toca AYUDA y lo vemos de nuevo.');
    await imagenEs('01-inicio.jpg');
    await expect(page.locator('#real-zona')).toBeHidden();
    await tocarAyuda(page);
    await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la barra blanca de arriba.');
    await tocarCorrecto(page, page.locator('#real-zona'));
    await imagenEs('02-resultados.jpg');

    // 2) La API falla → respaldo con capturas-reales/guion.json
    await page.evaluate(() => { window.__respuestaIA = null; });
    await tocarAyuda(page);
    await expect(page.locator('#tarjeta-texto')).toHaveText(guion[1].texto);
    await expect(page.locator('#franja')).toHaveText('Prototipo · datos ficticios · IA de respaldo');
    await tocarCorrecto(page, page.locator('#real-zona'));
    await imagenEs('03-producto.jpg');
    // 03: "Mover por mí" baja la pantalla por la persona (pasa a la talla)
    await tocarAyuda(page);
    await expect(page.locator('#tarjeta-texto')).toHaveText(guion[2].texto);
    await page.getByRole('button', { name: 'Mover por mí' }).click();
    await imagenEs('04-talla.jpg');
    for (const i of [3, 4]) {
      await tocarAyuda(page);
      await expect(page.locator('#tarjeta-texto')).toHaveText(guion[i].texto);
      await tocarCorrecto(page, page.locator('#real-zona'));
      await imagenEs(guion[i + 1].captura);
    }

    // 3) 06-pago: pausa y no se envía nada a la IA
    const llamadasAntes = await page.evaluate(() => window.__llamadasIA.length);
    const capturasAntes = await capturas(page);
    await expect(page.locator('#btn-ayuda')).toHaveText(/EN PAUSA/);
    await tocarAyuda(page);
    await expect(page.locator('#tarjeta-texto')).toHaveText(guion[5].texto);
    await expect(page.locator('#globo-alerta-titulo')).toHaveText(/Cuidado/);
    await expect(page.locator('#mirando')).toBeHidden();
    expect(await page.evaluate(() => window.__llamadasIA.length)).toBe(llamadasAntes);
    const c = await capturas(page);
    expect(c.tomadas).toBe(capturasAntes.tomadas);
    expect(c.tomadas).toBe(c.borradas);
    expect(c.guardadas).toBe(0);
  } finally {
    servidor.cerrar();
  }
});

test('18. Tienda real a pantalla completa: sin chrome simulado, la imagen no se mueve, avanza y "atrás" retrocede', async ({ page }) => {
  test.setTimeout(60000);
  await prepararIA(page, 'sin-ia');
  const servidor = await levantarServidor();
  try {
    await page.goto(servidor.base);
    await completarIncorporacion(page);
    await page.locator('#app-real').click();
    await expect(page.locator('#real-imagen')).toHaveAttribute('src', /01-inicio\.jpg$/);
    // Nada del "chrome" simulado a la vista
    for (const selector of ['.barra-estado', '#franja', '#url', '#barra-navegacion', '.rotulo-real', '#btn-ajustes']) {
      await expect(page.locator(selector)).toBeHidden();
    }
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#FFE600');
    // La captura ocupa toda la pantalla, de borde a borde
    const pantalla = page.viewportSize();
    const antes = await page.locator('#real-imagen').boundingBox();
    expect(Math.round(antes.x)).toBe(0);
    expect(Math.round(antes.y)).toBe(0);
    expect(Math.round(antes.width)).toBe(pantalla.width);
    expect(Math.round(antes.height)).toBe(pantalla.height);
    // La burbuja aparece encima, sin mover ni escalar la imagen
    await pedirAyudaPorPrimeraVez(page);
    await expect(page.locator('#tarjeta-texto')).toHaveText('Toca la barra blanca de arriba y escribe zapatillas.');
    const despues = await page.locator('#real-imagen').boundingBox();
    expect(despues).toEqual(antes);
    // La zona calza con la caja del guion convertida con la geometría real de la imagen
    const zona = await page.locator('#real-zona').boundingBox();
    const escala = Math.max(antes.width / 1080, antes.height / 2340);
    const desplazamientoX = (antes.width - 1080 * escala) / 2;
    expect(Math.abs(zona.x - (desplazamientoX + 0.167 * 1080 * escala))).toBeLessThan(2);
    expect(Math.abs(zona.y - 0.056 * 2340 * escala)).toBeLessThan(2);
    // Tocar la zona avanza; "atrás" vuelve a la captura anterior
    await tocarCorrecto(page, page.locator('#real-zona'));
    await expect(page.locator('#real-imagen')).toHaveAttribute('src', /02-resultados\.jpg$/);
    expect(await page.locator('#real-imagen').boundingBox()).toEqual(antes);
    // "Atrás" con una burbuja a la vista: vuelve a 01 y AYUDA reaparece (no queda escondido)
    await page.locator('#btn-ayuda').click();
    await expect(page.locator('#tarjeta')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#real-imagen')).toHaveAttribute('src', /01-inicio\.jpg$/);
    await expect(page.locator('#btn-ayuda')).toBeVisible();
    // "Atrás" en la primera captura vuelve al inicio del teléfono (no se sale de la app)
    await page.goBack();
    await expect(page.locator('.icono-app').first()).toHaveText('Pedir ayuda');
    await page.goForward();
    await expect(page.locator('.icono-app').first()).toHaveText('Pedir ayuda'); // historial de otra visita: no cuenta
    await page.locator('.icono-app', { hasText: 'Tienda real' }).click();
    await expect(page.locator('#real-imagen')).toHaveAttribute('src', /01-inicio\.jpg$/);
    // Menú discreto: Métricas, Créditos y Salir del modo
    await mantenerEsquina(page);
    await page.locator('#menu-creditos').click();
    await expect(page.locator('#creditos')).toContainText('Voz: Daniela (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0');
    await page.locator('#menu-salir').click();
    await expect(page.locator('.icono-app').first()).toHaveText('Pedir ayuda');
    await expect(page.locator('#barra-navegacion')).toBeVisible();
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1D4ED8');
  } finally {
    servidor.cerrar();
  }
});

test('19. frases.json: ids válidos y únicos, textos en español de Chile, y cubre las frases fijas de la app', async () => {
  const { frases } = JSON.parse(fs.readFileSync(path.join(RAIZ, 'frases.json'), 'utf8'));
  const ids = frases.map((f) => f.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const { id, texto } of frases) {
    expect(id).toMatch(/^[a-z0-9_]+$/);
    expect(typeof texto === 'string' && texto.trim().length > 0).toBe(true);
    expect(texto).not.toMatch(/\bvos\b|\btenés\b|\bquerés\b|\btocá\b/i); // sin voseo
  }
  const textos = new Set(frases.map((f) => f.texto));
  const obligatorias = [
    '¿Qué necesitas?', 'Esa no era. Toca AYUDA y lo vemos de nuevo.', 'Si necesitas más ayuda, toca AYUDA.',
    'Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.', 'No transfieras fuera de la tienda.',
    'No entregues claves.', 'Si dudas, llama a un familiar.', 'Aquí no miro. Recuerda: nunca compartas tu clave con nadie.',
    'No estoy seguro. ¿Quieres llamar a un familiar?', '¡Lo lograste! Hiciste la compra por tu cuenta.'
  ];
  for (const texto of obligatorias) expect(textos.has(texto), texto).toBe(true);
  const guion = JSON.parse(fs.readFileSync(path.join(RAIZ, 'capturas-reales', 'guion.json'), 'utf8')).pasos;
  for (const paso of guion) expect(textos.has(paso.texto), paso.texto).toBe(true);
});
