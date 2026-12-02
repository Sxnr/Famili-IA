'use strict';
/*
 * service-worker.js — Hace que Paso a Paso funcione sin internet.
 * Estrategia: al instalar guarda todos los archivos en caché; después
 * responde desde la caché y, si falta algo, lo pide a la red.
 * Al cambiar los archivos, sube VERSION para renovar la caché.
 */
const VERSION = 'paso-a-paso-v4';
const ARCHIVOS = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'guion.js',
  'tiendas.js',
  'privacidad.js',
  'manifest.json',
  'icons/icono.svg',
  'icons/icono-192.png',
  'icons/icono-512.png'
];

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

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  // Solo archivos propios (GET del mismo origen); no hay llamadas externas
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== self.location.origin) return;
  evento.respondWith(
    caches.match(pedido, { ignoreSearch: true }).then((enCache) => enCache || fetch(pedido).catch(() => caches.match('index.html')))
  );
});
