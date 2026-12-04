'use strict';
/*
 * privacidad.js — Límites de privacidad del asistente.
 *
 * 1) ocultarCamposSensibles: antes de "enviar" la estructura de la página a
 *    la IA, reemplaza contraseñas, tarjetas, RUT, claves y CVV por [OCULTO].
 * 2) esDominioProtegido: en pagos externos y bancos el asistente no mira.
 */
(function () {
  const OCULTO = '[OCULTO]';

  // Nombres de campo que delatan un dato sensible
  const PATRON_NOMBRE_SENSIBLE = /(contrase|clave|password|tarjeta|card|\brut\b|cvv|cvc|c[oó]digo de seguridad)/i;
  // Valores que parecen número de tarjeta (13 a 19 dígitos)
  const PATRON_TARJETA = /\b(?:\d[ -]?){12,18}\d\b/;
  // Valores que parecen RUT chileno (12.345.678-9)
  const PATRON_RUT = /\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/;
  // Tipos de autocompletado de tarjetas y contraseñas (no dependen del idioma de la etiqueta)
  const PATRON_AUTOCOMPLETAR_SENSIBLE = /^(cc-|current-password|new-password|one-time-code)/;

  const DOMINIOS_PROTEGIDOS = Object.freeze(['pasarela-ficticia.cl', 'pago-externo.cl', 'banco-ejemplo.cl']);

  function pareceDatoSensible(texto) {
    return PATRON_TARJETA.test(texto) || PATRON_RUT.test(texto);
  }

  function esCampoSensible(elemento) {
    if (elemento.tipo !== 'campo') return false;
    return elemento.tipoCampo === 'password' ||
      PATRON_AUTOCOMPLETAR_SENSIBLE.test(elemento.autocompletar || '') ||
      PATRON_NOMBRE_SENSIBLE.test(elemento.nombre || '') ||
      pareceDatoSensible(String(elemento.valor || ''));
  }

  /** Devuelve una copia del elemento con el dato sensible oculto. */
  function ocultarElemento(elemento) {
    if (esCampoSensible(elemento)) {
      return { ...elemento, valor: OCULTO, oculto: true };
    }
    // Textos y nombres de botones o títulos que contengan una tarjeta o un RUT
    const cambios = {};
    if (elemento.texto && pareceDatoSensible(elemento.texto)) cambios.texto = OCULTO;
    if (elemento.nombre && pareceDatoSensible(elemento.nombre)) cambios.nombre = OCULTO;
    return Object.keys(cambios).length ? { ...elemento, ...cambios, oculto: true } : elemento;
  }

  /**
   * Recibe la estructura de la página y devuelve una copia nueva (no muta la
   * original) con los campos sensibles como [OCULTO] y el total ocultado.
   */
  function ocultarCamposSensibles(estructuraPagina) {
    const elementos = (estructuraPagina.elementos || []).map(ocultarElemento);
    const camposOcultos = elementos.filter((e) => e.oculto).length;
    return { ...estructuraPagina, elementos, camposOcultos };
  }

  function obtenerDominio(url) {
    try {
      return new URL(url).hostname.replace(/\.$/, '').replace(/^www\./, '');
    } catch (error) {
      return '';
    }
  }

  /** ¿Es una página de pago externo o de banco? Ahí el asistente se pausa. */
  function esDominioProtegido(url) {
    const dominio = obtenerDominio(url);
    return DOMINIOS_PROTEGIDOS.some((d) => dominio === d || dominio.endsWith(`.${d}`));
  }

  /** ¿Este campo de la pantalla (un <input>) tiene un dato sensible? Lo usa la captura para taparlo. */
  function esCampoDelDomSensible(campo, nombreVisible) {
    return esCampoSensible({
      tipo: 'campo', tipoCampo: campo.type, nombre: nombreVisible || '',
      autocompletar: campo.autocomplete, valor: campo.value
    });
  }

  window.PasoPrivacidad = Object.freeze({
    esCampoDelDomSensible,
    OCULTO,
    ocultarCamposSensibles,
    esDominioProtegido,
    obtenerDominio
  });
})();
