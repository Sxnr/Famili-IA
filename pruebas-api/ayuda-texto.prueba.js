'use strict';
/*
 * Pruebas de /api/ayuda-texto y del control de origen compartido (node --test, sin red real).
 * Correr: node --test pruebas-api/
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');

process.env.CLAVE_TEXTO = 'clave-de-prueba';
const handler = require('../api/ayuda-texto');
const { validarConsultaTexto, enmascarar, SISTEMA_TEXTO } = require('../api/_texto');
const { origenPermitido } = require('../api/_http');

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
  assert.deepEqual(r.cuerpo, { texto: 'Toca la barra de arriba que dice Buscar.', nodoId: 'n1', confianza: 0.9, tipoMensaje: 'instruccion' });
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
