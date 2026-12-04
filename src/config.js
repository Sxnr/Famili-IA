'use strict';
/*
 * config.js — Configuración PÚBLICA de la app (no hay secretos aquí).
 *
 * urlIA: la función serverless propia en Vercel (/api/ayuda), en el MISMO dominio de la app.
 *        La app NUNCA llama directo al proveedor de IA y NUNCA lleva la clave: la clave vive en
 *        la variable de entorno ANTHROPIC_API_KEY de Vercel.
 *        Si la función no existe (doble clic en index.html, GitHub Pages) o no tiene clave,
 *        se usa el respaldo local (guion + mapeador) sin que la persona note nada.
 * tiempoMaximoMs: si la IA tarda más que esto, se usa el respaldo local.
 * vigenciaInstruccionMs: "Esa no era" solo dentro de este tiempo después de una instrucción.
 */
window.PASO_CONFIG = window.PASO_CONFIG || Object.freeze({
  urlIA: '/api/ayuda',
  tiempoMaximoMs: 6000,
  vigenciaInstruccionMs: 15000
});
