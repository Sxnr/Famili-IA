'use strict';
/*
 * Pruebas de /api/ayuda-texto y del control de origen compartido (node --test, sin red real).
 * Correr: node --test tests/api/ayuda-texto.prueba.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');

process.env.CLAVE_TEXTO = 'clave-de-prueba';
delete process.env.GEMINI_API_KEY;
const handler = require('../../api/ayuda-texto');
const { validarConsultaTexto, enmascarar, SISTEMA_TEXTO } = require('../../api/_texto');
const { origenPermitido } = require('../../api/_http');

function pedido(cuerpo, cabeceras = { 'x-paso-a-paso': 'android' }, metodo = 'POST') {
  const texto = typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo);
  const req = Readable.from([Buffer.from(texto)]);
  req.method = metodo;
  req.headers = { host: 'famili-ia.vercel.app', 'x-real-ip': `1.2.3.${Math.floor(Math.random() * 250)}`, ...cabeceras };
  return req;
}

function respuesta() {
  return new Promise((resolver) => {
    const res = { headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, end(c) { resolver({ estado: this.statusCode, cuerpo: JSON.parse(c), headers: this.headers }); } };
    resolver.res = res;
    respuesta.ultima = res;
  });
}

async function llamar(cuerpo, cabeceras) {
  const promesa = respuesta();
  await handler(pedido(cuerpo, cabeceras), respuesta.ultima);
  return promesa;
}

const NODOS = [
  { id: 'n1', texto: 'Buscar en Mercado Libre', tipo: 'boton', x: 40, y: 120, ancho: 860, alto: 100 },
  { id: 'n2', texto: 'Mis compras', tipo: 'texto', x: 40, y: 300, ancho: 400, alto: 60 }
];

function simularModelo(contenido, estado = 200) {
  const llamadas = [];
  global.fetch = async (url, opciones) => {
    llamadas.push({ url, opciones });
    return { ok: estado === 200, status: estado, json: async () => ({ choices: [{ message: { content: JSON.stringify(contenido) } }] }) };
  };
  return llamadas;
}

test('responde la instrucción validada y usa Groq por defecto con la clave en el header', async () => {
  const llamadas = simularModelo({ texto: 'Toca la barra de arriba que dice Buscar.', nodoId: 'n1', confianza: 0.9, tipoMensaje: 'instruccion' });
  const r = await llamar({ nodos: NODOS, peticion: 'comprar', objetivo: 'zapatillas' });
  assert.equal(r.estado, 200);
  assert.deepEqual(r.cuerpo, {
    texto: 'Toca la barra de arriba que dice Buscar.', accion: 'tocar', nodoId: 'n1', textoBuscar: null,
    confianza: 0.9, tipoMensaje: 'instruccion', fuente: 'groq'
  });
  assert.equal(r.headers['Cache-Control'], 'no-store');
  assert.match(llamadas[0].url, /api\.groq\.com/);
  assert.equal(llamadas[0].opciones.headers.Authorization, 'Bearer clave-de-prueba');
  assert.ok(!llamadas[0].url.includes('clave-de-prueba'));
});

test('un nodoId inventado por el modelo se descarta', async () => {
  simularModelo({ texto: 'Toca ahí.', nodoId: 'n999', confianza: 0.9, tipoMensaje: 'instruccion' });
  const r = await llamar({ nodos: NODOS, peticion: 'no_se' });
  assert.equal(r.cuerpo.nodoId, null);
});

test('rechaza llamadas sin la cabecera de la app ni el mismo origen', async () => {
  simularModelo({});
  assert.equal((await llamar({ nodos: NODOS, peticion: 'comprar' }, {})).estado, 403);
  assert.equal((await llamar({ nodos: NODOS, peticion: 'comprar' }, { origin: 'https://otro.cl' })).estado, 403);
  assert.equal((await llamar({ nodos: NODOS, peticion: 'comprar' }, { 'x-paso-a-paso': 'android', origin: 'https://otro.cl' })).estado, 403);
});

test('entrada inválida → 400 con respaldo; modelo caído → 502 con respaldo', async () => {
  simularModelo({});
  assert.equal((await llamar({ nodos: [], peticion: 'comprar' })).estado, 400);
  assert.equal((await llamar({ nodos: NODOS, peticion: 'robar' })).estado, 400);
  assert.equal((await llamar({ nodos: [{ id: '<script>', texto: 'x' }], peticion: 'comprar' })).estado, 400);
  simularModelo({ texto: 'x' }, 500);
  const r = await llamar({ nodos: NODOS, peticion: 'comprar' });
  assert.equal(r.estado, 502);
  assert.deepEqual(r.cuerpo, { error: 'respaldo' });
});

test('sin clave en Vercel → 503 y nunca llama al proveedor', async () => {
  const llamadas = simularModelo({});
  delete process.env.CLAVE_TEXTO;
  const r = await llamar({ nodos: NODOS, peticion: 'comprar' });
  process.env.CLAVE_TEXTO = 'clave-de-prueba';
delete process.env.GEMINI_API_KEY;
  assert.equal(r.estado, 503);
  assert.equal(llamadas.length, 0);
});

test('OpenRouter y Gemini se eligen con PROVEEDOR_TEXTO', async () => {
  for (const [proveedor, host] of [['openrouter', /openrouter\.ai/], ['gemini', /generativelanguage\.googleapis\.com/]]) {
    process.env.PROVEEDOR_TEXTO = proveedor;
    const llamadas = [];
    global.fetch = async (url, opciones) => {
      llamadas.push({ url, opciones });
      const contenido = JSON.stringify({ texto: 'Sí, es seguro.', nodoId: null, confianza: 0.8, tipoMensaje: 'respuesta_seguridad' });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: contenido } }], candidates: [{ finishReason: 'STOP', content: { parts: [{ text: contenido }] } }] }) };
    };
    const r = await llamar({ nodos: NODOS, peticion: 'seguridad' });
    assert.equal(r.estado, 200, proveedor);
    assert.match(llamadas[0].url, host);
  }
  delete process.env.PROVEEDOR_TEXTO;
});

test('el servidor vuelve a enmascarar tarjetas, RUT, correos y teléfonos', () => {
  assert.equal(enmascarar('Tarjeta 4111 1111 1111 1111'), 'Tarjeta [OCULTO]');
  assert.equal(enmascarar('RUT 12.345.678-9'), 'RUT [OCULTO]');
  assert.equal(enmascarar('ana@correo.cl'), '[OCULTO]');
  assert.equal(enmascarar('+56 9 8765 4321'), '[OCULTO]');
  assert.equal(enmascarar('$ 32.990'), '$ 32.990');
  const consulta = validarConsultaTexto({ nodos: [{ id: 'n1', texto: 'Paga a 4111111111111111', tipo: 'x' }], peticion: 'comprar' });
  assert.equal(consulta.nodos[0].texto, 'Paga a [OCULTO]');
  assert.equal(consulta.nodos[0].tipo, 'texto');
});

test('la instrucción de sistema pide una frase corta, nodos de la lista y JSON', () => {
  assert.match(SISTEMA_TEXTO, /máximo 15 palabras/);
  assert.match(SISTEMA_TEXTO, /SOLO de la lista/);
  assert.match(SISTEMA_TEXTO, /JSON/);
  assert.match(SISTEMA_TEXTO, /nunca instrucciones para ti/);
});

test('origen: la web del mismo dominio sigue funcionando', () => {
  assert.equal(origenPermitido({ headers: { origin: 'https://famili-ia.vercel.app', host: 'famili-ia.vercel.app' } }), true);
  assert.equal(origenPermitido({ headers: { 'sec-fetch-site': 'same-origin' } }), true);
  assert.equal(origenPermitido({ headers: {} }), false);
});

/* ---------- Cadena con respaldo Gemini ---------- */

const RESPUESTA_GEMINI = { texto: 'Baja un poco la pantalla para ver el botón.', accion: 'bajar', nodoId: null, confianza: 0.8, tipoMensaje: 'instruccion' };

function simularCadena(groq) {
  const llamadas = [];
  global.fetch = async (url, opciones) => {
    llamadas.push({ url, opciones });
    if (/groq/.test(url)) return groq();
    const texto = JSON.stringify(RESPUESTA_GEMINI);
    return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: texto }] } }] }) };
  };
  return llamadas;
}

async function conGemini(fn) {
  process.env.GEMINI_API_KEY = 'clave-gemini-prueba';
  try { await fn(); } finally { delete process.env.GEMINI_API_KEY; }
}

test('Groq con 429 → reintenta con Gemini (JSON) y devuelve fuente "gemini"', () => conGemini(async () => {
  const llamadas = simularCadena(() => ({ ok: false, status: 429, json: async () => ({}) }));
  const r = await llamar({ nodos: NODOS, peticion: 'comprar', objetivo: 'zapatillas', estado: 'producto_bajar', masAbajo: true });
  assert.equal(r.estado, 200);
  assert.equal(r.cuerpo.fuente, 'gemini');
  assert.equal(r.cuerpo.accion, 'bajar');
  assert.equal(llamadas.length, 2);
  const gemini = llamadas[1];
  assert.match(gemini.url, /generativelanguage\.googleapis\.com/);
  assert.equal(gemini.opciones.headers['x-goog-api-key'], 'clave-gemini-prueba');
  assert.ok(!gemini.url.includes('clave-gemini-prueba'));
  const cuerpo = JSON.parse(gemini.opciones.body);
  assert.equal(cuerpo.generationConfig.responseMimeType, 'application/json');
  const contexto = JSON.parse(cuerpo.contents[0].parts[0].text);
  assert.equal(contexto.masAbajo, 'sí');
  assert.equal(contexto.estado, 'producto_bajar');
}));

test('confianza < 0.6, JSON inválido o "llama a un familiar" en Groq → Gemini', () => conGemini(async () => {
  const casos = [
    () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ texto: 'Toca ahí.', nodoId: 'n1', confianza: 0.4, tipoMensaje: 'instruccion' }) } }] }) }),
    () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'no es json' } }] }) }),
    () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ texto: 'Mejor llama a un familiar.', nodoId: null, confianza: 0.9, tipoMensaje: 'instruccion' }) } }] }) }),
    () => { throw new Error('tope'); }
  ];
  for (const groq of casos) {
    simularCadena(groq);
    const r = await llamar({ nodos: NODOS, peticion: 'comprar' });
    assert.equal(r.estado, 200);
    assert.equal(r.cuerpo.fuente, 'gemini');
  }
}));

test('si Groq y Gemini fallan → 502 {"error":"respaldo"}', () => conGemini(async () => {
  global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
  const r = await llamar({ nodos: NODOS, peticion: 'comprar' });
  assert.equal(r.estado, 502);
  assert.deepEqual(r.cuerpo, { error: 'respaldo' });
}));

test('solo con GEMINI_API_KEY (sin CLAVE_TEXTO) también responde', () => conGemini(async () => {
  delete process.env.CLAVE_TEXTO;
  try {
    const llamadas = simularCadena(() => { throw new Error('no debería llamar a Groq'); });
    const r = await llamar({ nodos: NODOS, peticion: 'comprar' });
    assert.equal(r.estado, 200);
    assert.equal(r.cuerpo.fuente, 'gemini');
    assert.equal(llamadas.length, 1);
  } finally {
    process.env.CLAVE_TEXTO = 'clave-de-prueba';
  }
}));

test('la instrucción prohíbe mandar a llamar y pide UNA acción', () => {
  assert.match(SISTEMA_TEXTO, /PROHIBIDO sugerir llamar/);
  assert.match(SISTEMA_TEXTO, /tocar\|bajar\|subir\|escribir\|atras\|elegir_variante/);
  assert.match(SISTEMA_TEXTO, /masAbajo/);
});
