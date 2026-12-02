'use strict';
/*
 * config.js — Configuración PÚBLICA de la app (no hay secretos aquí).
 *
 * urlIA: dirección del servidor intermedio propio (Cloudflare Worker en /servidor).
 *        La app NUNCA llama directo al proveedor de IA y NUNCA lleva la clave.
 *        Si está vacía, se usa siempre el respaldo local (guion + mapeador).
 *        Ejemplo, después de desplegar: 'https://paso-a-paso-ia.<tu-cuenta>.workers.dev/ayuda'
 *        Si usas un dominio propio (no *.workers.dev), agrégalo también a connect-src
 *        en la Content-Security-Policy de index.html, o el navegador bloqueará la llamada.
 * tiempoMaximoMs: si la IA tarda más que esto, se usa el respaldo local.
 */
window.PASO_CONFIG = window.PASO_CONFIG || Object.freeze({
  urlIA: '',
  tiempoMaximoMs: 6000,
  vigenciaInstruccionMs: 15000 // "Esa no era" solo dentro de los 15 s siguientes a una instrucción
});
