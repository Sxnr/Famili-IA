'use strict';
/*
 * ia.js — Pide UNA instrucción al servidor intermedio propio (nunca directo al proveedor).
 * Si no hay URL configurada, no hay internet, tarda más de tiempoMaximoMs o la respuesta
 * no es válida, devuelve null y la app usa el respaldo local sin que la persona note nada.
 */
(function () {
  const TIPOS = Object.freeze(['instruccion', 'alerta_estafa', 'respuesta_seguridad', 'no_veo_bien']);

  function esCajaValida(caja) {
    return caja && ['x', 'y', 'ancho', 'alto'].every((k) => typeof caja[k] === 'number' && caja[k] >= 0 && caja[k] <= 1);
  }

  /** Acepta solo el esquema esperado; elementoId debe venir de la lista enviada. */
  function validarRespuesta(datos, idsPermitidos) {
    if (!datos || typeof datos !== 'object' || !TIPOS.includes(datos.tipoMensaje)) return null;
    if (typeof datos.texto !== 'string' || !datos.texto.trim() || datos.texto.length > 200) return null;
    const confianza = Number(datos.confianza);
    if (!Number.isFinite(confianza)) return null;
    const elementoId = typeof datos.elementoId === 'string' && idsPermitidos.has(datos.elementoId) ? datos.elementoId : null;
    return {
      paso: typeof datos.paso === 'string' ? datos.paso : '',
      texto: datos.texto.trim(),
      elementoId,
      confianza: Math.min(Math.max(confianza, 0), 1),
      tipoMensaje: datos.tipoMensaje,
      caja: esCajaValida(datos.caja) ? datos.caja : null
    };
  }

  /**
   * consulta: { imagen (base64 JPEG), elementos, peticion, objetivo }
   * Devuelve la respuesta validada o null (→ respaldo local).
   */
  async function pedirInstruccion(consulta) {
    const { urlIA, tiempoMaximoMs } = window.PASO_CONFIG || {};
    if (!urlIA || !navigator.onLine) return null;
    const control = new AbortController();
    const reloj = window.setTimeout(() => control.abort(), tiempoMaximoMs || 6000);
    try {
      const respuesta = await fetch(urlIA, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(consulta),
        signal: control.signal,
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!respuesta.ok) return null;
      const ids = new Set((consulta.elementos || []).map((e) => e.id));
      return validarRespuesta(await respuesta.json(), ids);
    } catch (error) {
      return null; // tardó, no hay red o respondió algo raro: respaldo local
    } finally {
      window.clearTimeout(reloj);
    }
  }

  window.PasoIA = Object.freeze({ pedirInstruccion, validarRespuesta });
})();
