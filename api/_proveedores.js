'use strict';
/*
 * api/_proveedores.js — Llamadas a los modelos de visión. Se elige con PROVEEDOR_IA:
 *   "gemini"    (por defecto) → Google Gemini, REST generateContent, clave GEMINI_API_KEY
 *   "anthropic" (alternativa)  → Claude, SDK oficial, clave ANTHROPIC_API_KEY
 * El modelo se cambia con MODELO_IA. Ninguna función registra la imagen.
 * Cada una devuelve el objeto JSON del modelo (sin validar) o null.
 */
const { SISTEMA, ESQUEMA_RESPUESTA, extraerJson, armarMensaje, textoDeContexto } = require('./_nucleo');

// Modelo por defecto de cada proveedor (una sola constante fácil de cambiar)
const MODELO_GEMINI = 'gemini-3.8-flash'; // Flash estable más reciente con visión (docs de Gemini, sep. 2026)
const MODELO_ANTHROPIC = 'claude-haiku-5-5';
const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';

/* ---------- Google Gemini (REST generateContent) ---------- */

function cuerpoGemini(consulta, conEsquema) {
  return {
    systemInstruction: { parts: [{ text: SISTEMA }] },
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType: 'image/jpeg', data: consulta.imagen } }, // la captura
        { text: textoDeContexto(consulta) } // lista de elementos + lo que pidió la persona
      ]
    }],
    generationConfig: {
      responseMimeType: 'application/json',
      ...(conEsquema ? { responseJsonSchema: ESQUEMA_RESPUESTA } : {}),
      temperature: 0.2, // (los Flash más nuevos la ignoran; se deja por si el modelo cambia)
      maxOutputTokens: 1024
    }
  };
}

async function llamarGemini(modelo, cuerpo, senal) {
  return fetch(`${URL_GEMINI}/${encodeURIComponent(modelo)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, // la clave nunca va en la URL
    body: JSON.stringify(cuerpo),
    signal: senal
  });
}

async function consultarGemini(consulta, senal) {
  const modelo = process.env.MODELO_IA || MODELO_GEMINI;
  let respuesta = await llamarGemini(modelo, cuerpoGemini(consulta, true), senal);
  // Si el modelo no acepta el esquema, se reintenta una vez solo con JSON (sin esquema).
  // Solo cuando el error habla del esquema: una clave mala no debe gastar una segunda llamada.
  if (respuesta.status === 400) {
    const error = await respuesta.text();
    if (!/schema/i.test(error)) return null;
    respuesta = await llamarGemini(modelo, cuerpoGemini(consulta, false), senal);
  }
  if (!respuesta.ok) return null;
  const datos = await respuesta.json();
  if (datos.promptFeedback && datos.promptFeedback.blockReason) return null; // bloqueado: respaldo local
  const candidato = Array.isArray(datos.candidates) ? datos.candidates[0] : null;
  if (!candidato || (candidato.finishReason && candidato.finishReason !== 'STOP')) return null;
  const partes = (candidato.content && candidato.content.parts) || [];
  return extraerJson(partes.map((p) => p.text || '').join(''));
}

/* ---------- Anthropic (alternativa) ---------- */

async function consultarAnthropic(consulta, senal) {
  const Anthropic = require('@anthropic-ai/sdk').default;
  const cliente = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 5500 });
  const respuesta = await cliente.messages.create({
    model: process.env.MODELO_IA || MODELO_ANTHROPIC,
    max_tokens: 2048,
    output_config: { effort: 'low' },
    system: SISTEMA,
    messages: armarMensaje(consulta)
  }, { signal: senal });
  if (respuesta.stop_reason === 'refusal') return null;
  return extraerJson(respuesta.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

const PROVEEDORES = Object.freeze({
  gemini: { consultar: consultarGemini, clave: () => process.env.GEMINI_API_KEY },
  anthropic: { consultar: consultarAnthropic, clave: () => process.env.ANTHROPIC_API_KEY }
});

/** Proveedor elegido con PROVEEDOR_IA (por defecto "gemini"); null si el nombre no existe. */
function proveedorActual() {
  return PROVEEDORES[(process.env.PROVEEDOR_IA || 'gemini').toLowerCase()] || null;
}

module.exports = { proveedorActual, MODELO_GEMINI, MODELO_ANTHROPIC };
