'use strict';
/*
 * api/ayuda.js — Función serverless de Vercel (Node) para Paso a Paso.
 *
 * Recibe UNA captura (JPEG en base64) + la lista de elementos tocables + lo que pidió la
 * persona, llama al modelo de visión y devuelve SOLO el JSON de la instrucción:
 *   { paso, texto, elementoId, confianza, tipoMensaje, caja }
 * Si algo falla responde {"error":"respaldo"} y la app usa su guion local.
 *
 * Seguridad y privacidad:
 *  - La clave se lee de process.env.ANTHROPIC_API_KEY (variable de entorno de Vercel).
 *    Nunca está en el repositorio ni en la app.
 *  - No registra ni guarda la imagen (no hay console.log del cuerpo).
 *  - Mismo dominio que la app: no se abre CORS a otros sitios.
 *  - Rechaza cuerpos de más de 4 MB y limita las solicitudes por IP por minuto.
 *    Ese límite vive en la memoria de cada instancia: es básico (ver README).
 */
const Anthropic = require('@anthropic-ai/sdk').default;
const { SISTEMA, validarConsulta, extraerJson, validarRespuesta, armarMensaje } = require('./_nucleo');

const TAMANO_MAXIMO = 4 * 1024 * 1024; // 4 MB
const SOLICITUDES_POR_MINUTO = 20;
const RESPALDO = { error: 'respaldo' };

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

async function consultarModelo(consulta) {
  const cliente = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 5500 });
  const respuesta = await cliente.messages.create({
    model: process.env.MODELO_IA || 'claude-haiku-5-5',
    max_tokens: 2048,
    output_config: { effort: 'low' }, // respuesta corta y rápida
    system: SISTEMA,
    messages: armarMensaje(consulta)
  });
  if (respuesta.stop_reason === 'refusal') return null; // la app usará su respaldo local
  return extraerJson(respuesta.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return responder(res, 405, RESPALDO);
  if (!origenPermitido(req)) return responder(res, 403, RESPALDO);
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'desconocida';
  if (superaElLimite(ip)) return responder(res, 429, RESPALDO);
  if (Number(req.headers['content-length'] || 0) > TAMANO_MAXIMO) return responder(res, 413, RESPALDO);
  if (!process.env.ANTHROPIC_API_KEY) return responder(res, 503, RESPALDO);
  try {
    const cuerpo = await leerCuerpo(req);
    if (cuerpo === null) return responder(res, 413, RESPALDO);
    const consulta = validarConsulta(JSON.parse(cuerpo));
    if (!consulta) return responder(res, 400, RESPALDO);
    const valida = validarRespuesta(await consultarModelo(consulta), new Set(consulta.elementos.map((e) => e.id)));
    return valida ? responder(res, 200, valida) : responder(res, 502, RESPALDO);
  } catch (error) {
    return responder(res, 502, RESPALDO); // sin detalles ni datos de la persona
  }
};

// Vercel: dejamos el cuerpo sin procesar para poder cortar a los 4 MB nosotros mismos
module.exports.config = { api: { bodyParser: false } };
