'use strict';
/*
 * api/_http.js — Piezas HTTP compartidas por las funciones de Vercel (no es una ruta: empieza con "_").
 * Límite por IP, lectura del cuerpo con tope, respuesta JSON sin caché y control de origen.
 */

/** Límite simple por IP y por minuto (en memoria de cada instancia; básico). */
function crearLimitador(porMinuto) {
  const contadores = new Map();
  return function superaElLimite(ip) {
    const minuto = Math.floor(Date.now() / 60000);
    for (const clave of contadores.keys()) if (!clave.endsWith(`:${minuto}`)) contadores.delete(clave);
    const clave = `${ip}:${minuto}`;
    const usados = (contadores.get(clave) || 0) + 1;
    contadores.set(clave, usados);
    return usados > porMinuto;
  };
}

function responder(res, estado, cuerpo) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = estado;
  res.end(JSON.stringify(cuerpo));
}

/** Lee el cuerpo por partes y corta apenas supera el máximo (null si lo supera). */
function leerCuerpo(req, maximo) {
  return new Promise((resolver, rechazar) => {
    let total = 0;
    const partes = [];
    req.on('data', (parte) => {
      total += parte.length;
      if (total > maximo) { resolver(null); req.destroy(); return; }
      partes.push(parte);
    });
    req.on('end', () => resolver(Buffer.concat(partes).toString('utf8')));
    req.on('error', rechazar);
  });
}

/**
 * ¿Quién llama?
 *  - La web: Origin del mismo dominio o, si el navegador no lo manda, Sec-Fetch-Site "same-origin".
 *  - La app Android (no es un navegador, no manda Origin): cabecera "X-Paso-A-Paso: android".
 *    Esa cabecera NO es un secreto (está en la APK): solo separa el tráfico. La protección real es
 *    el límite por IP, la validación estricta de la entrada y que la respuesta sea solo una frase.
 * Una solicitud sin nada de eso (p. ej. curl a secas) se rechaza.
 */
function origenPermitido(req) {
  if (String(req.headers['x-paso-a-paso'] || '') === 'android' && !req.headers.origin) return true;
  const origen = req.headers.origin;
  if (origen) {
    try { return new URL(origen).host === req.headers.host; } catch (error) { return false; }
  }
  return req.headers['sec-fetch-site'] === 'same-origin';
}

/** IP de quien llama: Vercel pone x-real-ip (x-forwarded-for lo puede inventar el cliente). */
function ipDe(req) {
  return String(req.headers['x-real-ip'] || '').trim() || 'desconocida';
}

/** Ejecuta fn(senal) con un tope de tiempo; null si no alcanza. */
async function conTope(ms, fn) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), ms);
  try {
    return await fn(control.signal);
  } finally {
    clearTimeout(reloj);
  }
}

module.exports = { crearLimitador, responder, leerCuerpo, origenPermitido, ipDe, conTope };
