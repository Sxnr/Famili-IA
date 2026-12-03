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
 *  - Mismo dominio que la web (o la app Android con su cabecera): no se abre CORS a otros sitios.
 *  - Rechaza cuerpos de más de 4 MB y limita las solicitudes por IP por minuto.
 *    Ese límite vive en la memoria de cada instancia: es básico (ver README).
 */
const { validarConsulta, validarRespuesta } = require('./_nucleo');
const { proveedorActual } = require('./_proveedores');

const { crearLimitador, responder, leerCuerpo, origenPermitido, ipDe, conTope } = require('./_http');

const TAMANO_MAXIMO = 4 * 1024 * 1024; // 4 MB
const SOLICITUDES_POR_MINUTO = 20;
const RESPALDO = { error: 'respaldo' };
const TIEMPO_MAXIMO_MS = 6000; // pasado esto, la app usa su respaldo local

/* Límite simple por IP y por minuto (en memoria de esta instancia; básico). */
const superaElLimite = crearLimitador(SOLICITUDES_POR_MINUTO);

/** Consulta al proveedor con un tope de 6 s; null si no responde a tiempo o falla. */
function consultarModelo(proveedor, consulta) {
  return conTope(TIEMPO_MAXIMO_MS, (senal) => proveedor.consultar(consulta, senal));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return responder(res, 405, RESPALDO);
  if (!origenPermitido(req)) return responder(res, 403, RESPALDO);
  if (superaElLimite(ipDe(req))) return responder(res, 429, RESPALDO);
  if (Number(req.headers['content-length'] || 0) > TAMANO_MAXIMO) return responder(res, 413, RESPALDO);
  const proveedor = proveedorActual();
  if (!proveedor || !proveedor.clave()) return responder(res, 503, RESPALDO); // sin proveedor o sin clave
  try {
    const cuerpo = await leerCuerpo(req, TAMANO_MAXIMO);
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
