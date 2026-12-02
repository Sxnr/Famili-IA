// @ts-check
/*
 * Pruebas e2e de Paso a Paso (MVP: una tienda, TiendaFácil) en el viewport de un Pixel 7.
 * Recorrido: incorporación → inicio → TiendaFácil → buscar → elegir → talla (con error)
 * → agregar → carrito → pagar → modo escudo → pasarela (pausa) → confirmar → compra exitosa.
 * La mayoría abre index.html desde el disco (file://). La prueba de la PWA usa un servidor local.
 */
const { test, expect, devices } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const URL_APP = 'file://' + path.join(RAIZ, 'index.html');
const TOTAL_PASOS = 10;

test.use({ ...devices['Pixel 7'] });

/* ---------- Ayudantes (pequeño "page object") ---------- */

async function completarIncorporacion(page) {
  await page.getByRole('button', { name: /Activar Paso a Paso/ }).click();
  await page.getByRole('button', { name: 'Está bien' }).click();
}

/** Abre la app y, si se pide, entra a TiendaFácil. */
async function abrirTelefono(page, entrarATienda) {
  await page.goto(URL_APP);
  await completarIncorporacion(page);
  if (entrarATienda) await page.locator('#app-tiendafacil').click();
}

/** En la tienda se usa la burbuja flotante; en el inicio, el ícono "Pedir ayuda". */
async function pedirAyudaYElegirZapatillas(page) {
  const burbuja = page.locator('#btn-ayuda');
  if (await burbuja.isVisible()) await burbuja.click();
  else await page.locator('#app-pasoapaso').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('¿Qué quieres comprar?');
  await page.getByRole('button', { name: 'Zapatillas', exact: true }).click();
}

/**
 * La burbuja (con sus botones) no se superpone con NINGÚN texto ni elemento
 * interactivo visible de la app, y hay exactamente una burbuja del asistente en el DOM.
 */
async function verificarBurbujaLimpia(page) {
  await expect(page.locator('.globo-asistente')).toHaveCount(1);
  expect(await page.locator('#tarjeta-acciones').count()).toBeLessThanOrEqual(1);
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

/** El asistente está en el paso N, resalta el elemento y su burbuja no tapa nada. */
async function esperarPaso(page, numero, selector) {
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso ${numero} de ${TOTAL_PASOS}`);
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', selector);
  await verificarBurbujaLimpia(page);
}

/** verification-loop: un toque incorrecto NO avanza y avisa con calma. */
async function tocarMalYVerificarQueNoAvanza(page, numero, selector, elementoIncorrecto) {
  const urlAntes = await page.locator('#url').inputValue();
  await page.locator(elementoIncorrecto).first().click();
  await expect(page.locator('#tarjeta-aviso')).toHaveText('Esa no era. No pasa nada, volvamos un paso atrás.');
  await esperarPaso(page, numero, selector);
  await expect(page.locator('#url')).toHaveValue(urlAntes);
}

/** El botón de ayuda no se superpone a ningún botón ni precio visible de la pantalla actual. */
async function verificarQuePedirAyudaNoTapa(page) {
  const choques = await page.evaluate(() => {
    const ayuda = document.querySelector('#btn-ayuda');
    if (ayuda.hidden) return [];
    const a = ayuda.getBoundingClientRect();
    const zona = document.querySelector('#pagina').getBoundingClientRect();
    return Array.from(document.querySelectorAll('#pagina button, #pagina .precio, #pagina .precio-grande'))
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .map(({ b, r }) => ({ b, r: { left: r.left, right: r.right, top: Math.max(r.top, zona.top), bottom: Math.min(r.bottom, zona.bottom) } }))
      .filter(({ r }) => r.bottom > r.top)
      .filter(({ r }) => r.left < a.right && a.left < r.right && r.top < a.bottom && a.top < r.bottom)
      .map(({ b }) => b.textContent.trim());
  });
  expect(choques).toEqual([]);
}

/** Abre Métricas desde Ajustes (la tecla M se prueba aparte: no funciona mientras se escribe). */
async function abrirMetricas(page) {
  await page.locator('#btn-ajustes').click();
  await page.locator('#btn-metricas').click();
  await expect(page.getByRole('dialog', { name: 'Métricas de la demo' })).toBeVisible();
}

/** Registra las llamadas a navigator.vibrate (el emulador no vibra). */
async function espiarVibracion(page) {
  await page.addInitScript(() => {
    window.__vibraciones = [];
    navigator.vibrate = (patron) => { window.__vibraciones.push(patron); return true; };
  });
}

/** Sin el asistente: compra hasta la pantalla de pago (con el mensaje falso ya cerrado). */
async function llegarAlPagoSinAsistente(page) {
  await abrirTelefono(page, true);
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await page.locator('#tf-resultados button').first().click();
  await page.getByRole('button', { name: '37', exact: true }).click();
  await page.locator('#tf-agregar').click();
  await page.locator('#tf-carrito').click();
  await page.locator('#tf-pagar').click();
  await page.getByRole('button', { name: 'Entendido, cerrar el mensaje falso' }).click();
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
  // Una sola pantalla de permiso, en lenguaje simple
  await expect(page.locator('#inc-permiso')).toHaveText(/Para ayudarte, miraré tu pantalla solo cuando toques AYUDA\. La borro al tiro y nunca miro tu banco\./);
  await expect(page.locator('#incorporacion input')).toHaveCount(0);
  await page.getByRole('button', { name: 'Está bien' }).click(); toques++;

  expect(toques).toBeLessThanOrEqual(2);
  await expect(page.locator('#incorporacion')).toBeHidden();
  await expect(page.locator('#pantalla-app')).toBeVisible();
  // Inicio del MVP: solo dos íconos grandes, "Pedir ayuda" primero
  await expect(page.locator('.icono-app')).toHaveText(['Pedir ayuda', 'TiendaFácil']);
  // En el inicio NO aparece la burbuja flotante
  await expect(page.locator('#btn-ayuda')).toBeHidden();
  // Saludo en una burbuja de chat, con Repetir, que no tapa los íconos
  await expect(page.locator('#tarjeta-texto')).toHaveText('Hola, soy Paso a Paso. Si no sabes qué hacer, toca Pedir ayuda.');
  await expect(page.getByRole('button', { name: 'Repetir' })).toBeVisible();
  await verificarBurbujaLimpia(page);
});

test('1. Recorrido completo en TiendaFácil: error en la talla, escudo, pasarela en pausa y compra', async ({ page }) => {
  await espiarVibracion(page);
  await abrirTelefono(page, false);
  await pedirAyudaYElegirZapatillas(page);

  // Paso 1 en el inicio: abrir la tienda. La respuesta de la persona aparece como globo claro.
  await esperarPaso(page, 1, '#app-tiendafacil');
  await expect(page.locator('#globo-persona')).toHaveText('Zapatillas');
  await tocarMalYVerificarQueNoAvanza(page, 1, '#app-tiendafacil', '#app-pasoapaso');
  await page.locator('#app-tiendafacil').click();

  await esperarPaso(page, 2, '#tf-form-busqueda');
  await expect(page.locator('#globo-persona')).toBeHidden(); // la respuesta se vio una sola vez
  await page.locator('#tf-buscar').click();

  await esperarPaso(page, 3, '#tf-form-busqueda');
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-form-busqueda').getByRole('button', { name: 'Buscar' }).click();

  await esperarPaso(page, 4, '#tf-resultados');
  await page.locator('#tf-resultados button').first().click();

  // Paso de talla: error demostrativo (tocar "Agregar" antes de elegir talla)
  await esperarPaso(page, 5, '#tf-tallas');
  await expect(page.locator('#tf-agregar')).toBeVisible(); // la burbuja no tapa "Agregar al carrito"
  await tocarMalYVerificarQueNoAvanza(page, 5, '#tf-tallas', '#tf-agregar');
  await expect(page.locator('#tf-carrito')).toHaveAccessibleName('Carrito, 0 productos');
  await page.getByRole('button', { name: '38', exact: true }).click();

  await esperarPaso(page, 6, '#tf-agregar');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón morado, Agregar al carrito.');
  await verificarQuePedirAyudaNoTapa(page);
  // Cambiar de talla está permitido (no es un error)
  await page.getByRole('button', { name: '39', exact: true }).click();
  await expect(page.locator('#tarjeta-aviso')).toBeHidden();
  await verificarBurbujaLimpia(page);
  await page.locator('#tf-agregar').click();

  await esperarPaso(page, 7, '#tf-carrito');
  await page.locator('#tf-carrito').click();

  await esperarPaso(page, 8, '#tf-pagar');
  await page.locator('#tf-pagar').click();

  // Modo escudo automático
  const escudo = page.getByRole('alertdialog');
  await expect(escudo).toBeVisible();
  await expect(page.locator('.globo-asistente')).toHaveCount(1); // el escudo reemplaza la burbuja anterior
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
  await expect(escudo).toHaveCount(0);
  await expect(page.locator('#tf-oferta')).toHaveCount(0);

  // Pagar con el banco: corregir un dato del formulario no cuenta como error
  await esperarPaso(page, 9, '#tf-pagar-banco');
  await expect(page.locator('#tarjeta-privacidad')).toContainText('Oculté 4 datos privados');
  await page.getByLabel('Dirección de despacho').click();
  await expect(page.locator('#tarjeta-aviso')).toBeHidden();
  await page.locator('#tf-pagar-banco').click();

  // Pasarela: el asistente se pausa y no mira
  await expect(page.locator('#url')).toHaveValue(/^https:\/\/pasarela-ficticia\.cl\//);
  await expect(page.locator('#btn-ayuda')).toHaveText(/EN PAUSA/);
  await expect(page.locator('#globo-alerta-titulo')).toHaveText(/⚠\s*Cuidado/);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  await expect(page.locator('#spotlight')).toBeHidden();
  await verificarBurbujaLimpia(page);
  await page.getByRole('button', { name: /Autorizar pago/ }).click();

  // De vuelta en la tienda: el asistente se reactiva solo para el último paso
  await esperarPaso(page, 10, '#tf-confirmar');
  await expect(page.locator('#btn-ayuda')).not.toHaveText(/EN PAUSA/);
  await page.locator('#tf-confirmar').click();

  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/compra-exitosa');
  await expect(page.locator('#tarjeta-texto')).toHaveText('¡Lo lograste! Hiciste la compra por tu cuenta.');
  await expect(page.getByText('Pedido TF-10293 (ficticio)')).toBeVisible();
  await verificarBurbujaLimpia(page); // la burbuja final no tapa la confirmación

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

test('2. En la pasarela de pago la burbuja se pausa aunque no se haya pedido ayuda', async ({ page }) => {
  await llegarAlPagoSinAsistente(page);
  await page.locator('#tf-pagar-banco').click();
  await expect(page.locator('#btn-ayuda')).toHaveText(/EN PAUSA/);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  await expect(page.getByRole('button', { name: /Autorizar pago/ })).toBeVisible();
  // Tocar EN PAUSA repite la advertencia
  await page.locator('#btn-ayuda').click();
  await expect(page.locator('#globo-alerta-titulo')).toBeVisible();
  // No se "envió" nada de la pasarela a la IA: lo último leído es el pago de la tienda
  await abrirMetricas(page);
  await expect(page.locator('#vista-ia')).toContainText('[OCULTO]');
  await expect(page.locator('#vista-ia')).not.toContainText('Monto');
  await page.locator('#btn-metricas-cerrar').click();
  await page.getByRole('button', { name: /Autorizar pago/ }).click();
  await expect(page.locator('#btn-ayuda')).not.toHaveText(/EN PAUSA/);
  await expect(page.locator('#tarjeta')).toBeHidden();
});

test('3. Los campos sensibles aparecen como [OCULTO]', async ({ page }) => {
  await llegarAlPagoSinAsistente(page);
  // Atajo de teclado M para el jurado
  await page.locator('body').press('m');
  await expect(page.getByRole('dialog', { name: 'Métricas de la demo' })).toBeVisible();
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

test('4. Tres errores en el mismo paso ofrecen llamar a un familiar', async ({ page }) => {
  await abrirTelefono(page, true);
  await pedirAyudaYElegirZapatillas(page);
  await esperarPaso(page, 2, '#tf-form-busqueda');
  for (let i = 0; i < 3; i++) await page.locator('#tf-carrito').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('No estoy seguro de cómo ayudarte. ¿Quieres llamar a un familiar?');
  await page.getByRole('button', { name: /Llamar a un familiar/ }).click();
  await expect(page.locator('#tarjeta-aviso')).toContainText('simulada');
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/');
  await expect(page.locator('.globo-asistente')).toHaveCount(1);
});

test('5. Una búsqueda sin resultados no salta pasos ni pide llamar a un familiar', async ({ page }) => {
  await abrirTelefono(page, true);
  await pedirAyudaYElegirZapatillas(page);
  await page.locator('#tf-buscar').fill('televisor');
  await page.locator('#tf-buscar').press('Enter');
  await expect(page.locator('#tarjeta-texto')).not.toContainText('familiar');
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso 2 de ${TOTAL_PASOS}`);
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', '#tf-form-busqueda');
});

test('6. "Ocultar" dice cómo volver y el botón de ayuda retoma el mismo paso', async ({ page }) => {
  await abrirTelefono(page, true);
  await pedirAyudaYElegirZapatillas(page);
  await esperarPaso(page, 2, '#tf-form-busqueda');
  await page.getByRole('button', { name: 'Ocultar' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('Si me necesitas, toca AYUDA.');
  await expect(page.locator('#spotlight')).toBeHidden();
  await expect(page.locator('.globo-asistente')).toHaveCount(1);
  await page.locator('#btn-ayuda').click();
  await esperarPaso(page, 2, '#tf-form-busqueda');
});

test('7. Accesibilidad móvil: botones con nombre y de al menos 56px, nombres de apps completos', async ({ page }) => {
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
  // Ningún nombre de app se trunca y ocupa como máximo 2 líneas
  const nombresMal = await page.evaluate(() => Array.from(document.querySelectorAll('.icono-app span')).filter((n) => {
    const alturaLinea = parseFloat(getComputedStyle(n).lineHeight);
    const boton = n.closest('button');
    return n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().height > alturaLinea * 2 + 1 ||
      getComputedStyle(n).textOverflow === 'ellipsis' || boton.scrollWidth > boton.clientWidth + 1;
  }).map((n) => n.textContent));
  expect(nombresMal).toEqual([]);

  await page.locator('#app-tiendafacil').click();
  await pedirAyudaYElegirZapatillas(page);
  expect(await revisarBotones()).toEqual([]);
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await page.locator('#tf-resultados button').first().click();
  expect(await revisarBotones()).toEqual([]);
  await page.locator('#btn-ajustes').click();
  expect(await revisarBotones()).toEqual([]);

  // Todos los campos tienen etiqueta
  const sinEtiqueta = await page.evaluate(() => Array.from(document.querySelectorAll('input'))
    .filter((i) => !document.querySelector(`label[for="${i.id}"]`) && !i.getAttribute('aria-label')).length);
  expect(sinEtiqueta).toBe(0);

  // Las burbujas se anuncian con aria-live="polite"
  await expect(page.locator('#tarjeta')).toHaveAttribute('aria-live', 'polite');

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

test('8. El botón de ayuda no aparece en el inicio y no tapa ningún botón ni precio', async ({ page }) => {
  await abrirTelefono(page, false);
  await page.locator('#btn-cerrar').click(); // "Ocultar" la bienvenida
  await expect(page.locator('#btn-ayuda')).toBeHidden();
  await page.locator('#app-tiendafacil').click();
  await expect(page.locator('#btn-ayuda')).toBeVisible();
  await verificarQuePedirAyudaNoTapa(page);
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await verificarQuePedirAyudaNoTapa(page);
  await page.locator('#tf-resultados button').first().click();
  await verificarQuePedirAyudaNoTapa(page);
  await page.getByRole('button', { name: '38', exact: true }).click();
  await page.locator('#tf-agregar').click();
  await page.locator('#tf-carrito').click();
  await verificarQuePedirAyudaNoTapa(page);
  await page.locator('#tf-pagar').click();
  await page.getByRole('button', { name: 'Entendido, cerrar el mensaje falso' }).click();
  await verificarQuePedirAyudaNoTapa(page);
  await page.locator('#tf-pagar-banco').click();
  await verificarQuePedirAyudaNoTapa(page);
  await page.getByRole('button', { name: /Autorizar pago/ }).click();
  await page.locator('#tf-confirmar').click();
  await verificarQuePedirAyudaNoTapa(page);
  await page.locator('#btn-inicio').click();
  await expect(page.locator('#btn-ayuda')).toBeHidden();
});

test('10. Botón de ayuda: circular de 64–72px, cambia de lado sin arrastrar y se pega al borde al arrastrarlo', async ({ page }) => {
  await abrirTelefono(page, true);
  const boton = page.locator('#btn-ayuda');
  const circulo = await page.locator('.btn-ayuda-circulo').boundingBox();
  expect(circulo.width).toBeGreaterThanOrEqual(64);
  expect(circulo.width).toBeLessThanOrEqual(72);
  expect(Math.abs(circulo.width - circulo.height)).toBeLessThan(1);
  await expect(page.locator('#btn-ayuda-texto')).toHaveText('AYUDA');
  expect(parseFloat(await page.locator('#btn-ayuda-texto').evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  const pantalla = await page.locator('#contenido').boundingBox();
  const derecha = await boton.boundingBox();
  expect(derecha.x + derecha.width / 2).toBeGreaterThan(pantalla.x + pantalla.width / 2); // abajo a la derecha

  // Alternativa sin arrastre: Ajustes → "Botón a la izquierda"
  await page.locator('#btn-ajustes').click();
  await page.getByRole('button', { name: 'Botón a la izquierda' }).click();
  await page.locator('#btn-ajustes-cerrar').click();
  await expect.poll(async () => {
    const b = await boton.boundingBox();
    return b.x + b.width / 2 < pantalla.x + pantalla.width / 2;
  }).toBe(true);
  await verificarQuePedirAyudaNoTapa(page);

  // Arrastre opcional con imán: se suelta cerca del centro-derecha y se pega al borde derecho
  const b = await boton.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(pantalla.x + pantalla.width * 0.7, b.y - 200, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => {
    const r = await boton.boundingBox();
    return Math.round(pantalla.x + pantalla.width - (r.x + r.width));
  }).toBeLessThan(30);
  await verificarQuePedirAyudaNoTapa(page); // si tapara un precio o un botón, se aparta solo
  // El arrastre no cuenta como toque
  await expect(page.locator('#tarjeta')).toBeHidden();
});

test('11. Capturas: se toman solo al pedir ayuda, se borran al tiro y no se guarda ninguna', async ({ page }) => {
  await abrirTelefono(page, true);
  await page.locator('#btn-ayuda').click();
  await expect(page.locator('#mirando')).toBeVisible(); // "Mirando…" junto al botón
  await expect(page.locator('#tarjeta-texto')).toHaveText('¿Qué quieres comprar?');
  await expect(page.locator('#mirando')).toBeHidden();
  await page.getByRole('button', { name: 'Zapatillas', exact: true }).click();
  await page.locator('#tf-buscar').click();
  await abrirMetricas(page);
  const texto = await page.locator('#metricas-lista').textContent();
  const [, tomadas, borradas, guardadas] = texto.match(/Capturas tomadas: (\d+) · Capturas borradas: (\d+) · Guardadas: (\d+)/);
  expect(Number(tomadas)).toBeGreaterThan(0);
  expect(borradas).toBe(tomadas);
  expect(guardadas).toBe('0');
});

test('12. Errores con voz calmada: no se ve, página caída y sin señal; los tres se recuperan', async ({ page, context }) => {
  await abrirTelefono(page, true);
  await pedirAyudaYElegirZapatillas(page);
  await esperarPaso(page, 2, '#tf-form-busqueda');
  const sinTecnicismos = async () => {
    const texto = await page.locator('#tarjeta-texto').textContent();
    expect(texto).not.toMatch(/error|404|500|null|undefined|excepción|falló/i);
    await expect(page.locator('#globo')).not.toHaveClass(/globo-alerta/); // burbuja azul, no de alerta
  };

  // 1. La IA no ve bien → "Mover por mí" (sin gesto) → vuelve al paso
  await abrirMetricas(page);
  await page.getByRole('button', { name: 'La IA no ve bien' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('No alcanzo a ver bien esa parte. Mueve la pantalla un poquito hacia arriba y la miramos de nuevo.');
  await sinTecnicismos();
  await page.getByRole('button', { name: 'Mover por mí' }).click();
  await esperarPaso(page, 2, '#tf-form-busqueda');

  // 2. Página caída → resalta la flechita redonda → recargar → vuelve al paso
  await abrirMetricas(page);
  await page.getByRole('button', { name: 'Página caída' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('La página de la tienda se quedó pegada, pero quédate tranquila: tu dinero está a salvo. Toquemos la flechita redonda para recargar.');
  await sinTecnicismos();
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', '#tf-recargar');
  await verificarBurbujaLimpia(page);
  await page.getByRole('button', { name: /Recargar/ }).click();
  await esperarPaso(page, 2, '#tf-form-busqueda');

  // 3. Sin señal (evento offline real) → espera → vuelve la conexión → reintenta solo
  await context.setOffline(true);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Se me fue la señal un segundo. No te preocupes, dame un momento y lo intentamos otra vez.');
  await sinTecnicismos();
  await context.setOffline(false);
  await esperarPaso(page, 2, '#tf-form-busqueda');

  // Desde el panel: la señal simulada vuelve sola
  await abrirMetricas(page);
  await page.getByRole('button', { name: 'Sin señal' }).click();
  await expect(page.locator('#tarjeta-texto')).toHaveText(/Se me fue la señal/);
  await esperarPaso(page, 2, '#tf-form-busqueda');
});

test('9. PWA: manifest correcto e instalable, y funciona sin internet', async ({ page, context }) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(RAIZ, 'manifest.json'), 'utf8'));
  expect(manifest).toMatchObject({
    name: 'Paso a Paso', short_name: 'PEDIR AYUDA', display: 'standalone', orientation: 'portrait',
    theme_color: '#1D4ED8', background_color: '#FAF7F0', start_url: './'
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
    await expect(page.locator('#app-pasoapaso')).toBeVisible();
    await page.locator('#app-tiendafacil').click();
    await expect(page.locator('#btn-ayuda')).toBeVisible();
    await expect(page.locator('#tf-buscar')).toBeVisible();
  } finally {
    await context.setOffline(false);
    servidor.close();
  }
});
