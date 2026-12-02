'use strict';
/*
 * service-worker.js — Hace que Paso a Paso funcione sin internet.
 * Estrategia: al instalar guarda los archivos de la app en caché; después responde
 * desde la caché y, si falta algo, lo pide a la red. Al cambiar archivos, sube VERSION.
 *
 * "Compartir captura" (share_target): la imagen que comparte la persona se recibe por
 * POST, se guarda SOLO en memoria hasta que la app la pide (una vez) y nunca en caché.
 * Las llamadas a la IA (otro origen, POST) nunca pasan por la caché.
 */
const VERSION = 'paso-a-paso-v8';
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'config.js', 'app.js', 'guion.js', 'tiendas.js',
  'privacidad.js', 'captura.js', 'ia.js', 'manifest.json', 'capturas-reales/guion.json',
  'icons/icono.svg', 'icons/icono-192.png', 'icons/icono-512.png'
];
let capturaCompartida = null; // solo en memoria, se entrega una vez y se suelta

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== VERSION).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

let entregada = null; // se resuelve cuando la app recoge la captura

async function recibirCompartido(evento) {
  const formulario = await evento.request.formData();
  const archivo = formulario.get('captura');
  capturaCompartida = archivo instanceof File ? archivo : null;
  // Mantiene vivo el service worker (máx. 30 s) hasta que la app pida la captura, para no perderla
  evento.waitUntil(new Promise((resolver) => {
    entregada = resolver;
    setTimeout(() => { capturaCompartida = null; resolver(); }, 30000);
  }));
  return Response.redirect('./?compartido=1', 303);
}

self.addEventListener('message', (evento) => {
  if (evento.data !== 'dame-la-captura' || !evento.ports[0]) return;
  evento.ports[0].postMessage(capturaCompartida);
  capturaCompartida = null; // entregada: no queda copia
  if (entregada) { entregada(); entregada = null; }
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return; // p. ej. el servidor de IA: directo a la red
  if (pedido.method === 'POST' && url.pathname.endsWith('/compartir')) {
    evento.respondWith(recibirCompartido(evento));
    return;
  }
  if (pedido.method !== 'GET') return;
  evento.respondWith(
    caches.match(pedido, { ignoreSearch: true }).then((enCache) => enCache || fetch(pedido).catch(() => caches.match('index.html')))
  );
});
