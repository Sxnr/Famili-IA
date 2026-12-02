// @ts-check
/*
 * Pruebas e2e de Paso a Paso como app móvil (viewport de un Pixel 7).
 * La mayoría abre index.html directo desde el disco (file://), igual que con
 * doble clic. La prueba de la PWA sin internet levanta un servidor local.
 */
const { test, expect, devices } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const URL_APP = 'file://' + path.join(RAIZ, 'index.html');

test.use({ ...devices['Pixel 7'] });

/* ---------- Ayudantes (pequeño "page object") ---------- */

async function completarIncorporacion(page) {
  await page.getByRole('button', { name: /Activar Paso a Paso/ }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
}

/** Abre la app y, si se indica, toca el ícono de una app del teléfono. */
async function abrirTelefono(page, idApp) {
  await page.goto(URL_APP);
  await completarIncorporacion(page);
  if (idApp) await page.locator(`#app-${idApp}`).click();
}

async function pedirAyudaYElegirZapatillas(page) {
  await page.locator('#btn-ayuda').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('¿Qué quieres comprar?');
  await page.getByRole('button', { name: 'Zapatillas', exact: true }).click();
}

/** Comprueba que el asistente esté en el paso N y resalte el elemento indicado. */
async function esperarPaso(page, numero, selector) {
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso ${numero} de 9`);
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', selector);
}

/** verification-loop: un toque incorrecto NO avanza y avisa con calma. */
async function tocarMalYVerificarQueNoAvanza(page, numero, selector, elementoIncorrecto) {
  const urlAntes = await page.locator('#url').inputValue();
  await page.locator(elementoIncorrecto).first().click();
  await expect(page.locator('#tarjeta-aviso')).toHaveText('Esa no era. No pasa nada, volvamos un paso atrás.');
  await esperarPaso(page, numero, selector);
  await expect(page.locator('#url')).toHaveValue(urlAntes);
}

/** La hoja del asistente no debe tapar el elemento resaltado. */
async function verificarQueLaHojaNoTapa(page, selector) {
  const seCruzan = await page.evaluate((sel) => {
    const objetivo = document.querySelector(sel).getBoundingClientRect();
    const hoja = document.querySelector('#tarjeta').getBoundingClientRect();
    return objetivo.top < hoja.bottom && hoja.top < objetivo.bottom;
  }, selector);
  expect(seCruzan).toBe(false);
}

async function abrirMetricas(page) {
  await page.locator('body').press('m');
  await expect(page.getByRole('dialog', { name: 'Métricas de la demo' })).toBeVisible();
}

/** Registra las llamadas a navigator.vibrate (el emulador no vibra). */
async function espiarVibracion(page) {
  await page.addInitScript(() => {
    window.__vibraciones = [];
    navigator.vibrate = (patron) => { window.__vibraciones.push(patron); return true; };
  });
}

/* ---------- Pruebas ---------- */

test('0. La incorporación se completa en máximo 2 toques y no pide contraseña ni correo', async ({ page }) => {
  await page.goto(URL_APP);
  let toques = 0;
  const camposProhibidos = 'input[type="password"], input[type="email"], input[autocomplete*="password"], input[autocomplete="email"]';

  await expect(page.locator('.chat-burbuja')).toContainText('Abuela, te mando tu ayudante para comprar por internet');
  await expect(page.locator(`#incorporacion ${camposProhibidos}`)).toHaveCount(0);
  await page.getByRole('button', { name: /Activar Paso a Paso/ }).click(); toques++;

  await expect(page.getByText('Listo. Usamos la cuenta que ya tienes abierta en este teléfono')).toBeVisible();
  await expect(page.locator('#incorporacion input')).toHaveCount(0);
  await page.getByRole('button', { name: 'Empezar' }).click(); toques++;

  expect(toques).toBeLessThanOrEqual(2);
  await expect(page.locator('#incorporacion')).toBeHidden();
  await expect(page.locator('#pantalla-app')).toBeVisible();
  // Pantalla de inicio del teléfono con las 4 apps y la burbuja anclada y visible
  for (const app of ['TiendaFácil', 'MercadoSur', 'Correo', 'Banco Ejemplo']) {
    await expect(page.getByRole('button', { name: app, exact: true })).toBeVisible();
  }
  await expect(page.locator('#btn-ayuda')).toBeVisible();
  await expect(page.locator('#btn-ayuda')).toContainText('PEDIR AYUDA');
  await expect(page.locator('#tarjeta-texto')).toContainText('Hola, soy Paso a Paso');
  await expect(page.locator('#btn-repetir')).toBeVisible();
});

test('1. Recorrido completo en TiendaFácil: error en la talla, modo escudo y vibración', async ({ page }) => {
  await espiarVibracion(page);
  await abrirTelefono(page);
  await pedirAyudaYElegirZapatillas(page);

  // Paso 1 en la pantalla de inicio: abrir la tienda (Correo no es una tienda)
  await esperarPaso(page, 1, '#inicio-tiendas');
  await tocarMalYVerificarQueNoAvanza(page, 1, '#inicio-tiendas', '#app-correo');
  await page.locator('#app-tiendafacil').click();

  await esperarPaso(page, 2, '#tf-form-busqueda');
  await page.locator('#tf-buscar').click();

  await esperarPaso(page, 3, '#tf-form-busqueda');
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-form-busqueda').getByRole('button', { name: 'Buscar' }).click();

  await esperarPaso(page, 4, '#tf-resultados');
  await page.locator('#tf-resultados button').first().click();

  // Paso de talla: primero un error (tocar "Agregar" antes de elegir talla)
  await esperarPaso(page, 5, '#tf-tallas');
  await tocarMalYVerificarQueNoAvanza(page, 5, '#tf-tallas', '#tf-agregar');
  await expect(page.locator('#tf-carrito')).toHaveAccessibleName('Carrito, 0 productos');
  await page.getByRole('button', { name: '38', exact: true }).click();

  await esperarPaso(page, 6, '#tf-agregar');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón morado, Agregar al carrito.');
  await verificarQueLaHojaNoTapa(page, '#tf-agregar');
  // Cambiar de talla está permitido (no es un error)
  await page.getByRole('button', { name: '39', exact: true }).click();
  await expect(page.locator('#tarjeta-aviso')).toBeHidden();
  await page.locator('#tf-agregar').click();

  await esperarPaso(page, 7, '#tf-carrito');
  await page.locator('#tf-carrito').click();

  await esperarPaso(page, 8, '#tf-pagar');
  await page.locator('#tf-pagar').click();

  // Modo escudo automático
  const escudo = page.getByRole('alertdialog');
  await expect(escudo).toBeVisible();
  await expect(escudo).toContainText('Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.');
  await expect(escudo.locator('li')).toHaveText([
    'No transfieras fuera de la tienda.', 'No entregues claves.', 'Si dudas, llama a un familiar.'
  ]);
  await expect(page.locator('#btn-ayuda')).toBeHidden();
  // Si toca el mensaje falso, se bloquea y explica por qué
  await page.getByRole('button', { name: 'Transferir ahora' }).click();
  await expect(page.locator('#escudo-bloqueo')).toContainText('Ese mensaje es falso');
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/pago');
  await page.getByRole('button', { name: 'Entendido, cerrar el mensaje falso' }).click();
  await expect(escudo).toBeHidden();
  await expect(page.locator('#tf-oferta')).toHaveCount(0);

  await esperarPaso(page, 9, '#tf-confirmar');
  // Revisar o corregir un dato del formulario no cuenta como error
  await page.getByLabel('Dirección de despacho').click();
  await expect(page.locator('#tarjeta-aviso')).toBeHidden();
  await page.locator('#tf-confirmar').click();

  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/compra-exitosa');
  await expect(page.locator('#tarjeta-texto')).toHaveText('¡Lo lograste! Hiciste la compra por tu cuenta.');

  // Vibración breve en cada error y doble en el modo escudo
  const vibraciones = await page.evaluate(() => window.__vibraciones);
  expect(vibraciones.filter((v) => typeof v === 'number')).toHaveLength(2);
  expect(vibraciones).toContainEqual([150, 100, 150]);

  await abrirMetricas(page);
  const lista = page.locator('#metricas-lista');
  await expect(lista).toContainText('TiendaFácil');
  await expect(lista).toContainText('elegirTalla: 1');
  await expect(lista).toContainText('Sí (bloqueado)');
  await expect(lista).toContainText('4 campos');
});

test('2. Recorrido completo en MercadoSur con el mismo guion, incluida la pausa en pago externo', async ({ page }) => {
  await abrirTelefono(page, 'mercadosur');
  await pedirAyudaYElegirZapatillas(page);

  await esperarPaso(page, 2, '#ms-btn-menu');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón Menú, arriba a la izquierda.');
  await tocarMalYVerificarQueNoAvanza(page, 2, '#ms-btn-menu', '.ms-logo');
  await page.locator('#ms-btn-menu').click();
  await esperarPaso(page, 3, '#ms-form-busqueda');
  // Cerrar el menú no deja a la persona atascada
  await page.getByRole('button', { name: 'Cerrar menú' }).click();
  await expect(page.locator('#tarjeta-aviso')).toHaveText('Esa no era. No pasa nada, volvamos un paso atrás.');
  await expect(page.locator('#ms-menu')).toBeVisible();
  await page.locator('#ms-buscar').fill('zapatillas');
  await page.locator('#ms-menu').getByRole('button', { name: 'Buscar' }).click();

  await esperarPaso(page, 4, '#ms-resultados');
  await page.locator('#ms-resultados button').nth(1).click();

  await esperarPaso(page, 5, '#ms-tallas');
  await page.getByRole('button', { name: '40', exact: true }).click();

  await esperarPaso(page, 6, '#ms-agregar');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón verde, Añadir.');
  await page.getByRole('button', { name: 'Añadir' }).click();

  // El carrito está en la barra de abajo: la hoja sube para no taparlo
  await esperarPaso(page, 7, '#ms-carrito');
  await expect(page.locator('#tarjeta')).toHaveClass(/hoja-arriba/);
  await verificarQueLaHojaNoTapa(page, '#ms-carrito');
  await page.locator('#ms-carrito').click();

  await esperarPaso(page, 8, '#ms-pagar');
  await page.getByRole('button', { name: 'Ir a pagar' }).click();

  await esperarPaso(page, 9, '#ms-confirmar');
  await page.getByRole('button', { name: 'Continuar al pago' }).click();

  // Pago externo: el asistente se pausa y no mira
  await expect(page.locator('#url')).toHaveValue(/^https:\/\/pago-externo\.cl\//);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  await expect(page.locator('#spotlight')).toBeHidden();

  await page.getByRole('button', { name: 'Autorizar pago' }).click();
  await expect(page.locator('#url')).toHaveValue('https://mercadosur.cl/gracias');
  await expect(page.locator('#tarjeta-texto')).toHaveText('¡Lo lograste! Hiciste la compra por tu cuenta.');
});

test('3. En Correo la burbuja no aparece', async ({ page }) => {
  await abrirTelefono(page, 'correo');
  await expect(page.locator('#url')).toHaveValue('https://correo.ejemplo.cl/bandeja');
  await expect(page.locator('#btn-ayuda')).toBeHidden();
  await expect(page.locator('#tarjeta')).toBeHidden();
  await expect(page.locator('#spotlight')).toBeHidden();
  // Al volver al inicio, la burbuja reaparece
  await page.getByRole('button', { name: 'Inicio' }).click();
  await expect(page.locator('#btn-ayuda')).toBeVisible();
});

test('4. En Banco Ejemplo la burbuja se pausa y no mira', async ({ page }) => {
  await abrirTelefono(page, 'banco');
  await expect(page.locator('#url')).toHaveValue(/^https:\/\/banco-ejemplo\.cl\//);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  await expect(page.locator('#spotlight')).toBeHidden();
  await page.locator('#btn-cerrar').click();
  const burbuja = page.locator('#btn-ayuda');
  await expect(burbuja).toBeVisible();
  await expect(burbuja).toHaveText(/EN PAUSA/);
  await burbuja.click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  // No se "envió" nada del banco a la IA
  await abrirMetricas(page);
  await expect(page.locator('#vista-ia')).not.toContainText('Clave del banco');
});

test('5. Los campos sensibles aparecen como [OCULTO]', async ({ page }) => {
  // Se usa la tienda SIN el asistente para llegar al pago
  await abrirTelefono(page, 'tiendafacil');
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await page.locator('#tf-resultados button').first().click();
  await page.getByRole('button', { name: '37', exact: true }).click();
  await page.locator('#tf-agregar').click();
  await page.locator('#tf-carrito').click();
  await page.locator('#tf-pagar').click();
  await page.getByRole('button', { name: 'Entendido, cerrar el mensaje falso' }).click();

  await abrirMetricas(page);
  const vista = page.locator('#vista-ia');
  await expect(vista).toContainText('[OCULTO]');
  const texto = await vista.textContent();
  expect((texto.match(/\[OCULTO\]/g) || []).length).toBe(4);
  for (const secreto of ['4111', '11.111.111-1', 'ficticia123', '"123"']) {
    expect(texto).not.toContain(secreto);
  }
  await expect(page.locator('#metricas-lista')).toContainText('4 campos');

  // La función también funciona sola
  const resultado = await page.evaluate(() => window.PasoPrivacidad.ocultarCamposSensibles({
    elementos: [
      { tipo: 'campo', tipoCampo: 'password', nombre: 'Clave', valor: 'abc' },
      { tipo: 'campo', tipoCampo: 'text', nombre: 'Comentario', valor: '12.345.678-5' },
      { tipo: 'campo', tipoCampo: 'text', nombre: 'Nombre', valor: 'Rosa' }
    ]
  }));
  expect(resultado.elementos.map((e) => e.valor)).toEqual(['[OCULTO]', '[OCULTO]', 'Rosa']);
  expect(resultado.camposOcultos).toBe(2);
});

test('6. Tres errores en el mismo paso ofrecen llamar a un familiar', async ({ page }) => {
  await abrirTelefono(page, 'tiendafacil');
  await pedirAyudaYElegirZapatillas(page);
  await esperarPaso(page, 2, '#tf-form-busqueda');
  for (let i = 0; i < 3; i++) await page.locator('#tf-carrito').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('No estoy seguro de cómo ayudarte. ¿Quieres llamar a un familiar?');
  await page.getByRole('button', { name: /Llamar a un familiar/ }).click();
  await expect(page.locator('#tarjeta-aviso')).toContainText('simulada');
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/');
});

test('7. Una búsqueda sin resultados no salta pasos ni pide llamar a un familiar', async ({ page }) => {
  await abrirTelefono(page, 'tiendafacil');
  await pedirAyudaYElegirZapatillas(page);
  await page.locator('#tf-buscar').fill('televisor');
  await page.locator('#tf-buscar').press('Enter');
  await expect(page.locator('#tarjeta-texto')).not.toContainText('familiar');
  await expect(page.locator('#tarjeta-progreso')).toHaveText('Paso 2 de 9');
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', '#tf-form-busqueda');
});

test('8. Accesibilidad móvil: botones con nombre y de al menos 56px, sin gestos obligatorios', async ({ page }) => {
  await abrirTelefono(page);

  const revisarBotones = () => page.evaluate(() => {
    const nombre = (b) => (b.getAttribute('aria-label') || b.textContent || '').trim();
    return Array.from(document.querySelectorAll('button'))
      .filter((b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden')
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ b, r }) => !nombre(b) || r.width < 56 || r.height < 56)
      .map(({ b, r }) => `${nombre(b) || '(sin nombre)'} ${Math.round(r.width)}x${Math.round(r.height)}`);
  });

  // Inicio del teléfono + bienvenida
  expect(await revisarBotones()).toEqual([]);
  // Tienda con el asistente preguntando
  await page.locator('#app-tiendafacil').click();
  await pedirAyudaYElegirZapatillas(page);
  expect(await revisarBotones()).toEqual([]);
  // Ficha de producto con tallas
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await page.locator('#tf-resultados button').first().click();
  expect(await revisarBotones()).toEqual([]);
  // Ajustes
  await page.getByRole('button', { name: 'Ajustes' }).click();
  expect(await revisarBotones()).toEqual([]);

  // Todos los campos tienen etiqueta
  const sinEtiqueta = await page.evaluate(() => Array.from(document.querySelectorAll('input'))
    .filter((i) => !document.querySelector(`label[for="${i.id}"]`) && !i.getAttribute('aria-label')).length);
  expect(sinEtiqueta).toBe(0);

  // La tarjeta anuncia los cambios con aria-live="polite"
  await expect(page.locator('#tarjeta [aria-live="polite"]')).toHaveCount(1);

  // Tamaño de texto A++ y vibración desactivable
  await page.getByRole('button', { name: 'Texto muy grande' }).click();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('28px');
  await page.getByRole('button', { name: 'Vibración: sí' }).click();
  await expect(page.getByRole('button', { name: 'Vibración: no' })).toHaveAttribute('aria-pressed', 'false');

  // En el celular la app ocupa toda la pantalla (sin marco) y no hay scroll horizontal
  const anchos = await page.evaluate(() => [document.querySelector('#telefono').getBoundingClientRect().width, window.innerWidth]);
  expect(anchos[0]).toBe(anchos[1]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('9. PWA: manifest correcto e instalable, y funciona sin internet', async ({ page, context }) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(RAIZ, 'manifest.json'), 'utf8'));
  expect(manifest).toMatchObject({
    name: 'Paso a Paso', short_name: 'PEDIR AYUDA', display: 'standalone', orientation: 'portrait',
    theme_color: '#1E3A8A', background_color: '#FAF7F0', start_url: './'
  });
  for (const tamano of ['192x192', '512x512']) {
    const icono = manifest.icons.find((i) => i.sizes === tamano);
    expect(icono).toBeTruthy();
    expect(fs.existsSync(path.join(RAIZ, icono.src))).toBe(true);
  }

  // Servidor local mínimo (el service worker necesita http/https)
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
    await page.reload(); // ahora la página queda controlada por el service worker
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await completarIncorporacion(page);
    await expect(page.locator('#btn-ayuda')).toBeVisible();
    await page.locator('#app-tiendafacil').click();
    await expect(page.locator('#tf-buscar')).toBeVisible();
  } finally {
    await context.setOffline(false);
    servidor.close();
  }
});
