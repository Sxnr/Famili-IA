// @ts-check
/*
 * Pruebas e2e del recorrido de Paso a Paso.
 * Se abre index.html directo desde el disco (file://), igual que con doble clic.
 */
const { test, expect } = require('@playwright/test');
const path = require('path');

const URL_APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

/* ---------- Ayudantes (pequeño "page object") ---------- */

async function completarIncorporacion(page) {
  await page.getByRole('button', { name: /Activar Paso a Paso/ }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
}

async function abrirApp(page, demo) {
  await page.goto(URL_APP);
  await completarIncorporacion(page);
  if (demo) await page.getByRole('button', { name: demo }).click();
}

async function pedirAyudaYElegirZapatillas(page) {
  await page.locator('#btn-ayuda').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('¿Qué quieres comprar?');
  await page.getByRole('button', { name: 'Zapatillas', exact: true }).click();
}

/** Comprueba que el asistente esté en el paso N y resalte el elemento indicado. */
async function esperarPaso(page, numero, selector) {
  await expect(page.locator('#tarjeta-progreso')).toHaveText(`Paso ${numero} de 8`);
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

async function abrirMetricas(page) {
  await page.locator('body').press('m');
  await expect(page.getByRole('dialog', { name: 'Métricas de la demo' })).toBeVisible();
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
  await expect(page.locator(`#incorporacion ${camposProhibidos}`)).toHaveCount(0);
  await expect(page.locator('#incorporacion input')).toHaveCount(0);
  await page.getByRole('button', { name: 'Empezar' }).click(); toques++;

  expect(toques).toBeLessThanOrEqual(2);
  await expect(page.locator('#incorporacion')).toBeHidden();
  await expect(page.locator('#app')).toBeVisible();
  // El botón queda anclado y visible de inmediato, y el asistente saluda con "Repetir"
  await expect(page.locator('#btn-ayuda')).toBeVisible();
  await expect(page.locator('#btn-ayuda')).toContainText('PEDIR AYUDA');
  await expect(page.locator('#tarjeta-texto')).toContainText('Hola, soy Paso a Paso');
  await expect(page.locator('#btn-repetir')).toBeVisible();
});

test('1. Recorrido completo en TiendaFácil con un error en la talla y modo escudo', async ({ page }) => {
  await abrirApp(page, 'Tienda 1: TiendaFácil');
  await pedirAyudaYElegirZapatillas(page);

  await esperarPaso(page, 1, '#tf-form-busqueda');
  await page.locator('#tf-buscar').click();

  await esperarPaso(page, 2, '#tf-form-busqueda');
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-form-busqueda').getByRole('button', { name: 'Buscar' }).click();

  await esperarPaso(page, 3, '#tf-resultados');
  await page.locator('#tf-resultados button').first().click();

  // Paso de talla: primero un error (tocar "Agregar" antes de elegir talla)
  await esperarPaso(page, 4, '#tf-tallas');
  await tocarMalYVerificarQueNoAvanza(page, 4, '#tf-tallas', '#tf-agregar');
  await expect(page.locator('#tf-carrito')).toHaveAccessibleName('Carrito, 0 productos');
  await page.getByRole('button', { name: '38', exact: true }).click();

  await esperarPaso(page, 5, '#tf-agregar');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón morado, Agregar al carrito.');
  // Cambiar de talla está permitido (no es un error)
  await page.getByRole('button', { name: '39', exact: true }).click();
  await expect(page.locator('#tarjeta-aviso')).toBeHidden();
  await page.locator('#tf-agregar').click();

  await esperarPaso(page, 6, '#tf-carrito');
  await page.locator('#tf-carrito').click();

  await esperarPaso(page, 7, '#tf-pagar');
  await page.locator('#tf-pagar').click();

  // Modo escudo automático
  const escudo = page.getByRole('alertdialog');
  await expect(escudo).toBeVisible();
  await expect(escudo).toContainText('Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.');
  await expect(escudo.locator('li')).toHaveText([
    'No transfieras fuera de la tienda.', 'No entregues claves.', 'Si dudas, llama a un familiar.'
  ]);
  // Si toca el mensaje falso, se bloquea y explica por qué
  await page.getByRole('button', { name: 'Transferir ahora' }).click();
  await expect(page.locator('#escudo-bloqueo')).toContainText('Ese mensaje es falso');
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/pago');
  await page.getByRole('button', { name: 'Entendido, cerrar el mensaje falso' }).click();
  await expect(escudo).toBeHidden();
  await expect(page.locator('#tf-oferta')).toHaveCount(0);

  await esperarPaso(page, 8, '#tf-revision');
  // Revisar o corregir un dato del formulario no cuenta como error
  await page.getByLabel('Dirección de despacho').click();
  await expect(page.locator('#tarjeta-aviso')).toBeHidden();
  await page.locator('#tf-confirmar').click();

  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/compra-exitosa');
  await expect(page.locator('#tarjeta-texto')).toHaveText('¡Lo lograste! Hiciste la compra por tu cuenta.');

  await abrirMetricas(page);
  const lista = page.locator('#metricas-lista');
  await expect(lista).toContainText('TiendaFácil');
  await expect(lista).toContainText('elegirTalla: 1');
  await expect(lista).toContainText('Sí (bloqueado)');
  await expect(lista).toContainText('4 campos');
});

test('2. Recorrido completo en MercadoSur con el mismo guion, incluida la pausa en pago externo', async ({ page }) => {
  await abrirApp(page, 'Tienda 2: MercadoSur');
  await pedirAyudaYElegirZapatillas(page);

  await esperarPaso(page, 1, '#ms-btn-menu');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón Menú, arriba a la izquierda.');
  await tocarMalYVerificarQueNoAvanza(page, 1, '#ms-btn-menu', '#ms-carrito');
  await page.locator('#ms-btn-menu').click();
  await esperarPaso(page, 2, '#ms-form-busqueda');
  // Cerrar el menú no deja a la persona atascada: el guion vuelve a "Menú"
  await page.getByRole('button', { name: 'Cerrar menú' }).click();
  await expect(page.locator('#tarjeta-aviso')).toHaveText('Esa no era. No pasa nada, volvamos un paso atrás.');
  await expect(page.locator('#ms-menu')).toBeVisible();
  await page.locator('#ms-buscar').fill('zapatillas');
  await page.locator('#ms-buscar').fill('zapatillas');
  await page.locator('#ms-menu').getByRole('button', { name: 'Buscar' }).click();

  await esperarPaso(page, 3, '#ms-resultados');
  await page.locator('#ms-resultados button').nth(1).click();

  await esperarPaso(page, 4, '#ms-tallas');
  await page.getByRole('button', { name: '40', exact: true }).click();

  await esperarPaso(page, 5, '#ms-agregar');
  await expect(page.locator('#tarjeta-texto')).toHaveText('Toca el botón verde, Añadir.');
  await page.getByRole('button', { name: 'Añadir' }).click();

  await esperarPaso(page, 6, '#ms-carrito');
  await page.locator('#ms-carrito').click();

  await esperarPaso(page, 7, '#ms-pagar');
  await page.getByRole('button', { name: 'Ir a pagar' }).click();

  await esperarPaso(page, 8, '#ms-revision');
  await page.getByRole('button', { name: 'Continuar al pago' }).click();

  // Pago externo: el asistente se pausa y no mira
  await expect(page.locator('#url')).toHaveValue(/^https:\/\/pago-externo\.cl\//);
  await expect(page.locator('#tarjeta-texto')).toHaveText('Aquí no miro. Recuerda: nunca compartas tu clave con nadie.');
  await expect(page.locator('#spotlight')).toBeHidden();
  await expect(page.locator('#estado-extension')).toHaveText('En pausa');

  await page.getByRole('button', { name: 'Autorizar pago' }).click();
  await expect(page.locator('#url')).toHaveValue('https://mercadosur.cl/gracias');
  await expect(page.locator('#tarjeta-texto')).toHaveText('¡Lo lograste! Hiciste la compra por tu cuenta.');
});

test('3. En "Correo" el asistente no se activa', async ({ page }) => {
  await abrirApp(page, 'Correo (el asistente no se activa)');
  const boton = page.locator('#btn-ayuda');
  await expect(boton).toBeDisabled();
  await expect(boton).toHaveText(/Paso a Paso solo funciona en tiendas online/);
  await expect(page.locator('#icono-extension')).toBeDisabled();
  await expect(page.locator('#tarjeta')).toBeHidden();
  await expect(page.locator('#spotlight')).toBeHidden();
});

test('4. Los campos sensibles aparecen como [OCULTO]', async ({ page }) => {
  // Se usa la tienda SIN el asistente para llegar al pago
  await abrirApp(page, 'Tienda 1: TiendaFácil');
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

test('5. Tres errores en el mismo paso ofrecen llamar a un familiar', async ({ page }) => {
  await abrirApp(page, 'Tienda 1: TiendaFácil');
  await pedirAyudaYElegirZapatillas(page);
  await esperarPaso(page, 1, '#tf-form-busqueda');
  for (let i = 0; i < 3; i++) await page.locator('#tf-carrito').click();
  await expect(page.locator('#tarjeta-texto')).toHaveText('No estoy seguro de cómo ayudarte. ¿Quieres llamar a un familiar?');
  await page.getByRole('button', { name: /Llamar a un familiar/ }).click();
  await expect(page.locator('#tarjeta-aviso')).toContainText('simulada');
  await expect(page.locator('#url')).toHaveValue('https://tiendafacil.cl/');
});

test('7. Una búsqueda sin resultados no salta pasos ni pide llamar a un familiar', async ({ page }) => {
  await abrirApp(page, 'Tienda 1: TiendaFácil');
  await pedirAyudaYElegirZapatillas(page);
  await page.locator('#tf-buscar').fill('televisor');
  await page.locator('#tf-buscar').press('Enter');
  await expect(page.locator('#tarjeta-texto')).not.toContainText('familiar');
  await expect(page.locator('#tarjeta-progreso')).toHaveText('Paso 1 de 8');
  await expect(page.locator('#spotlight')).toHaveAttribute('data-objetivo', '#tf-form-busqueda');
});

test('6. Accesibilidad: botones con nombre accesible y de al menos 48px', async ({ page }) => {
  await abrirApp(page, 'Tienda 1: TiendaFácil');
  await pedirAyudaYElegirZapatillas(page);
  await page.locator('#tf-buscar').fill('zapatillas');
  await page.locator('#tf-buscar').press('Enter');
  await page.locator('#tf-resultados button').first().click();

  const problemas = await page.evaluate(() => {
    const nombre = (b) => (b.getAttribute('aria-label') || b.textContent || '').trim();
    return Array.from(document.querySelectorAll('button'))
      .filter((b) => b.offsetParent !== null || getComputedStyle(b).position === 'fixed')
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ b, r }) => !nombre(b) || r.width < 48 || r.height < 48)
      .map(({ b, r }) => `${nombre(b) || '(sin nombre)'} ${Math.round(r.width)}x${Math.round(r.height)}`);
  });
  expect(problemas).toEqual([]);

  // Todos los campos tienen etiqueta
  const sinEtiqueta = await page.evaluate(() => Array.from(document.querySelectorAll('input'))
    .filter((i) => !document.querySelector(`label[for="${i.id}"]`) && !i.getAttribute('aria-label')).length);
  expect(sinEtiqueta).toBe(0);

  // La tarjeta anuncia los cambios con aria-live="polite"
  await expect(page.locator('#tarjeta [aria-live="polite"]')).toHaveCount(1);

  // Tamaño de texto A++
  await page.getByRole('button', { name: 'Texto muy grande' }).click();
  const tamano = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  expect(tamano).toBe('28px');
});
