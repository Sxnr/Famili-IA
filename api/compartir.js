'use strict';
/*
 * api/compartir.js — Respaldo del "Compartir captura" (share_target).
 * Normalmente el service worker intercepta el POST a /compartir y la imagen nunca llega aquí.
 * Si el service worker aún no estaba activo, esta ruta evita un 405: no lee ni guarda la imagen
 * y lleva a la app, que pedirá compartir de nuevo con calma.
 */
module.exports = function handler(req, res) {
  req.resume(); // descarta el cuerpo sin leerlo
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 303;
  res.setHeader('Location', '/?compartido=1');
  res.end();
};

module.exports.config = { api: { bodyParser: false } };
