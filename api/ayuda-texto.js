'use strict';
/*
 * api/ayuda-texto.js — Capa 2 de la app Android de Famili-IA (IA de texto con nivel gratuito).
 *
 * Recibe SOLO la lista de elementos visibles (ya enmascarados en el teléfono) + lo que pidió la
 * persona, y devuelve UNA acción: { texto, accion, nodoId, textoBuscar, confianza, tipoMensaje, fuente }.
 *
 * Cadena con respaldo: primero PROVEEDOR_TEXTO (groq por defecto, clave CLAVE_TEXTO, tope 4 s);
 * si falla, tarda, responde 429, JSON inválido o confianza < 0.6 → Gemini Flash con GEMINI_API_KEY
 * (salida JSON, tope 5 s). Si ambos fallan: {"error":"respaldo"} y la app da su propia orientación.
 * Las claves solo viven en las variables de entorno de Vercel.
 * No registra el contenido. Límite por IP. Cuerpo máximo de 64 KB.
 */
const { crearLimitador, responder, leerCuerpo, origenPermitido, ipDe, conTope } = require('./_http');
const { validarConsultaTexto, validarRespuestaTexto, cadenaTexto, CONFIANZA_MINIMA } = require('./_texto');

const TAMANO_MAXIMO = 64 * 1024;
const SOLICITUDES_POR_MINUTO = 30;
const RESPALDO = { error: 'respaldo' };
const superaElLimite = crearLimitador(SOLICITUDES_POR_MINUTO);

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return responder(res, 405, RESPALDO);
  if (!origenPermitido(req)) return responder(res, 403, RESPALDO);
  if (superaElLimite(ipDe(req))) return responder(res, 429, RESPALDO);
  if (Number(req.headers['content-length'] || 0) > TAMANO_MAXIMO) return responder(res, 413, RESPALDO);
  const pasos = cadenaTexto();
  if (pasos.length === 0) return responder(res, 503, RESPALDO);
  let consulta;
  try {
    const cuerpo = await leerCuerpo(req, TAMANO_MAXIMO);
    if (cuerpo === null) return responder(res, 413, RESPALDO);
    consulta = validarConsultaTexto(JSON.parse(cuerpo));
  } catch (error) {
    consulta = null;
  }
  if (!consulta) return responder(res, 400, RESPALDO);
  const ids = new Set(consulta.nodos.map((n) => n.id));
  for (const paso of pasos) {
    try {
      const datos = await conTope(paso.tope, (senal) => paso.consultar(consulta, senal));
      const valida = validarRespuestaTexto(datos, ids);
      if (valida && valida.confianza >= CONFIANZA_MINIMA) return responder(res, 200, { ...valida, fuente: paso.fuente });
    } catch (error) {
      // tope, red o JSON inválido: se pasa al siguiente (sin registrar detalles ni contenido)
    }
  }
  return responder(res, 502, RESPALDO);
};

module.exports.config = { api: { bodyParser: false } };
