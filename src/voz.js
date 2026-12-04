'use strict';
/*
 * voz.js — La voz del asistente.
 *
 * - Frases fijas (frases.json): se reproduce /audio/<id>.ogg, generado con la voz
 *   Daniela (es_AR, Piper) por el workflow .github/workflows/voces.yml.
 * - Frases dinámicas (las de la IA) o si un audio no existe o falla: speechSynthesis
 *   (es-CL > es-US > es-ES > es). Sin errores visibles.
 * Siempre se llama dentro de un toque de la persona (política de autoplay de Android).
 * Voz: Daniela (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0.
 */
(function () {
  const VOCES_PREFERIDAS = ['es-CL', 'es-US', 'es-ES'];
  const idPorTexto = new Map();      // texto normalizado → id
  const audiosDisponibles = new Set(); // ids con audio generado (audio/indice.json)
  let turno = 0;                       // cada vez que se habla, lo anterior se corta
  let audioActual = null;

  const normalizar = (texto) => String(texto).trim().replace(/\s+/g, ' ').toLowerCase();

  /** Carga frases.json y la lista de audios generados. Si falla (p. ej. file://), solo habrá voz del sistema. */
  async function cargar() {
    try {
      const datos = await (await fetch('frases.json', { cache: 'no-cache' })).json();
      datos.frases.forEach((f) => idPorTexto.set(normalizar(f.texto), f.id));
    } catch (error) { /* sin frases: todo por voz del sistema */ }
    try {
      const respuesta = await fetch('audio/indice.json', { cache: 'no-cache' });
      if (respuesta.ok) (await respuesta.json()).forEach((id) => audiosDisponibles.add(id));
    } catch (error) { /* todavía no se generan los audios */ }
  }

  function idDe(texto) {
    return idPorTexto.get(normalizar(texto)) || null;
  }

  function elegirVoz() {
    if (!('speechSynthesis' in window)) return null;
    const voces = window.speechSynthesis.getVoices();
    const idioma = (v) => v.lang.replace('_', '-');
    for (const preferido of VOCES_PREFERIDAS) {
      const voz = voces.find((v) => idioma(v).startsWith(preferido));
      if (voz) return voz;
    }
    return voces.find((v) => idioma(v).startsWith('es')) || null;
  }

  /** Voz del sistema. Resuelve al terminar (o con un tope, por si el navegador no avisa). */
  function decirConSintesis(texto) {
    return new Promise((resolver) => {
      if (!('speechSynthesis' in window)) return resolver();
      try {
        const frase = new SpeechSynthesisUtterance(texto);
        const voz = elegirVoz();
        if (voz) frase.voice = voz;
        frase.lang = voz ? voz.lang : 'es-CL';
        frase.rate = 0.9;
        const tope = window.setTimeout(resolver, 1500 + texto.length * 90);
        frase.onend = frase.onerror = () => { window.clearTimeout(tope); resolver(); };
        window.speechSynthesis.speak(frase);
      } catch (error) {
        resolver();
      }
    });
  }

  /** Reproduce audio/<id>.ogg. Resuelve true si sonó entero, false si falló (→ voz del sistema). */
  function reproducir(id, miTurno) {
    return new Promise((resolver) => {
      const audio = new Audio(`audio/${id}.ogg`);
      audioActual = audio;
      let vigilar = null;
      const terminar = (sono) => { window.clearInterval(vigilar); resolver(sono); };
      audio.onended = () => terminar(true);
      audio.onerror = () => terminar(false);
      audio.play().catch(() => terminar(false));
      vigilar = window.setInterval(() => {
        if (miTurno !== turno) { audio.pause(); terminar(true); }
      }, 200);
    });
  }

  /** Corta lo que se esté diciendo. */
  function detener() {
    turno += 1;
    if (audioActual) { audioActual.pause(); audioActual = null; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  /** Dice una o varias frases seguidas (cada una con su audio si existe). */
  async function decir(partes) {
    detener();
    const miTurno = turno;
    for (const parte of [].concat(partes).filter(Boolean)) {
      if (miTurno !== turno) return;
      const id = idDe(parte);
      const sono = id && audiosDisponibles.has(id) ? await reproducir(id, miTurno) : false;
      if (!sono && miTurno === turno) await decirConSintesis(parte);
    }
  }

  window.PasoVoz = Object.freeze({ cargar, decir, detener, idDe });
})();
