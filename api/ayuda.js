'use strict';
/*
 * api/ayuda.js — Función serverless de Vercel (Node) para Paso a Paso.
 *
 * Recibe UNA captura (JPEG en base64) + la lista de elementos tocables + lo que pidió la
 * persona, llama al modelo de visión y devuelve SOLO el JSON de la instrucción:
 *   { paso, texto, elementoId, confianza, tipoMensaje, caja }
 * Si algo falla (o tarda más de 6 s) responde {"error":"respaldo"} y la app usa su guion local.
 *
 * Proveedor: PROVEEDOR_IA = "gemini" (por defecto, clave GEMINI_API_KEY) | "anthropic"
 * (clave ANTHROPIC_API_KEY). Modelo: MODELO_IA. Ver api/_proveedores.js.
 *
 * Seguridad y privacidad:
 *  - Las claves se leen solo de variables de entorno de Vercel. Nunca están en el repo ni en la app.
 *  - No registra ni guarda la imagen (no hay console.log del cuerpo).
 *  - Mismo dominio que la app: no se abre CORS a otros sitios.
 *  - Rechaza cuerpos de más de 4 MB y limita las solicitudes por IP por minuto.
 *    Ese límite vive en la memoria de cada instancia: es básico (ver README).
 */
const { validarConsulta, validarRespuesta } = require('./_nucleo');
const { proveedorActual } = require('./_proveedores');

const TAMANO_MAXIMO = 4 * 1024 * 1024; // 4 MB
const SOLICITUDES_POR_MINUTO = 20;
const RESPALDO = { error: 'respaldo' };
const TIEMPO_MAXIMO_MS = 6000; // pasado esto, la app usa su respaldo local

/* Límite simple por IP y por minuto (en memoria de esta instancia; básico). */
const contadores = new Map();
function superaElLimite(ip) {
  const minuto = Math.floor(Date.now() / 60000);
  for (const clave of contadores.keys()) if (!clave.endsWith(`:${minuto}`)) contadores.delete(clave);
  const clave = `${ip}:${minuto}`;
  const usados = (contadores.get(clave) || 0) + 1;
  contadores.set(clave, usados);
  return usados > SOLICITUDES_POR_MINUTO;
}

function responder(res, estado, cuerpo) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = estado;
  res.end(JSON.stringify(cuerpo));
}

/** Lee el cuerpo por partes (sin que la plataforma lo procese antes) y corta apenas supera el máximo. */
function leerCuerpo(req) {
  return new Promise((resolver, rechazar) => {
    let total = 0;
    const partes = [];
    req.on('data', (parte) => {
      total += parte.length;
      if (total > TAMANO_MAXIMO) { resolver(null); req.destroy(); return; }
      partes.push(parte);
    });
    req.on('end', () => resolver(Buffer.concat(partes).toString('utf8')));
    req.on('error', rechazar);
  });
}

/**
 * Solo el mismo sitio de la app: el Origin debe ser el mismo dominio o, si el navegador no lo
 * manda, Sec-Fetch-Site debe ser "same-origin". Una solicitud sin ninguno (p. ej. curl) se rechaza.
 */
function origenPermitido(req) {
  const origen = req.headers.origin;
  if (origen) {
    try { return new URL(origen).host === req.headers.host; } catch (error) { return false; }
  }
  return req.headers['sec-fetch-site'] === 'same-origin';
}

/** Consulta al proveedor con un tope de 6 s; null si no responde a tiempo o falla. */
async function consultarModelo(proveedor, consulta) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
  try {
    return await proveedor.consultar(consulta, control.signal);
  } finally {
    clearTimeout(reloj);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return responder(res, 405, RESPALDO);
  if (!origenPermitido(req)) return responder(res, 403, RESPALDO);
  // Vercel pone x-real-ip (x-forwarded-for lo puede inventar el cliente)
  const ip = String(req.headers['x-real-ip'] || '').trim() || 'desconocida';
  if (superaElLimite(ip)) return responder(res, 429, RESPALDO);
  if (Number(req.headers['content-length'] || 0) > TAMANO_MAXIMO) return responder(res, 413, RESPALDO);
  const proveedor = proveedorActual();
  if (!proveedor || !proveedor.clave()) return responder(res, 503, RESPALDO); // sin proveedor o sin clave
  try {
    const cuerpo = await leerCuerpo(req);
    if (cuerpo === null) return responder(res, 413, RESPALDO);
    const consulta = validarConsulta(JSON.parse(cuerpo));
    if (!consulta) return responder(res, 400, RESPALDO);
    const valida = validarRespuesta(await consultarModelo(proveedor, consulta), new Set(consulta.elementos.map((e) => e.id)));
    return valida ? responder(res, 200, valida) : responder(res, 502, RESPALDO);
  } catch (error) {
    return responder(res, 502, RESPALDO); // sin detalles ni datos de la persona
  }
};

// Vercel: dejamos el cuerpo sin procesar para poder cortar a los 4 MB nosotros mismos
module.exports.config = { api: { bodyParser: false } };
