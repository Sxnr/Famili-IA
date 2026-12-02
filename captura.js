'use strict';
/*
 * captura.js — UNA captura interna de la pantalla, solo cuando la persona toca AYUDA.
 *
 * Sin librerías externas: se clona lo visible de la app, se le copian los estilos,
 * se ocultan los datos sensibles (••••), se serializa a SVG con <foreignObject>,
 * se dibuja en un <canvas> de máximo 720px de ancho y se exporta a JPEG (calidad 0.7).
 * Quien la pide debe llamar a borrar() apenas termine: vacía el canvas y suelta todo.
 * Nunca se guarda en localStorage, IndexedDB, caché ni en el servidor.
 */
(function () {
  const ANCHO_MAXIMO = 720;
  const CALIDAD_JPEG = 0.7;
  const TAPADO = '••••';
  // Propiedades de estilo que se copian al clon (suficientes para que la IA "vea" la pantalla)
  const PROPIEDADES = [
    'display', 'position', 'top', 'left', 'right', 'bottom', 'box-sizing', 'width', 'height',
    'min-height', 'margin', 'padding', 'border', 'border-radius', 'background-color', 'color',
    'font-family', 'font-size', 'font-weight', 'line-height', 'text-align', 'white-space',
    'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap', 'grid-template-columns',
    'grid-column', 'grid-row', 'justify-items', 'overflow', 'opacity', 'fill', 'stroke', 'list-style'
  ];

  function copiarEstilos(origen, destino) {
    const calculado = getComputedStyle(origen);
    destino.setAttribute('style', PROPIEDADES.map((p) => `${p}:${calculado.getPropertyValue(p)}`).join(';'));
  }

  /** Clona lo visible y reemplaza visualmente los datos sensibles por •••• */
  function clonarSinDatosSensibles(raiz, esSensible) {
    const clon = raiz.cloneNode(true);
    const originales = [raiz, ...raiz.querySelectorAll('*')];
    const copias = [clon, ...clon.querySelectorAll('*')];
    originales.forEach((original, i) => {
      copiarEstilos(original, copias[i]);
      if (original.tagName === 'INPUT') {
        // Se tapan los datos sensibles y también los personales (nombre, dirección); solo el buscador se ve
        const esBuscador = original.type === 'search';
        copias[i].setAttribute('value', esSensible(original) || (!esBuscador && original.value) ? TAPADO : original.value);
      }
    });
    clon.querySelectorAll('script, template').forEach((n) => n.remove());
    return clon;
  }

  function cargarImagen(fuente) {
    return new Promise((resolver, rechazar) => {
      const imagen = new Image();
      imagen.onload = () => resolver(imagen);
      imagen.onerror = () => rechazar(new Error('no se pudo dibujar la captura'));
      imagen.src = fuente;
    });
  }

  /**
   * Toma la captura. Devuelve { base64, ancho, alto, borrar() }.
   * base64 es el JPEG sin el prefijo "data:image/jpeg;base64,".
   */
  async function capturar(raiz, esSensible) {
    const caja = raiz.getBoundingClientRect();
    const ancho = Math.max(1, Math.round(caja.width));
    const alto = Math.max(1, Math.round(caja.height));
    const clon = clonarSinDatosSensibles(raiz, esSensible);
    clon.style.marginTop = `${-raiz.scrollTop}px`; // solo lo que se ve en pantalla
    clon.style.height = 'auto';
    clon.style.overflow = 'visible';
    const marco = document.createElement('div');
    marco.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    marco.setAttribute('style', `width:${ancho}px;height:${alto}px;overflow:hidden;background:#FFFFFF`);
    marco.appendChild(clon);
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">` +
      `<foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(marco)}</foreignObject></svg>`;

    let imagen = await cargarImagen('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    svg = null;
    const escala = Math.min(ANCHO_MAXIMO / ancho, window.devicePixelRatio || 1);
    let lienzo = document.createElement('canvas');
    lienzo.width = Math.round(ancho * escala);
    lienzo.height = Math.round(alto * escala);
    let contexto = lienzo.getContext('2d');
    contexto.fillStyle = '#FFFFFF';
    contexto.fillRect(0, 0, lienzo.width, lienzo.height);
    contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    const captura = {
      base64: lienzo.toDataURL('image/jpeg', CALIDAD_JPEG).split(',')[1],
      ancho: lienzo.width,
      alto: lienzo.height,
      /** Borra la captura al instante: vacía el canvas y suelta todas las referencias. */
      borrar() {
        if (contexto) contexto.clearRect(0, 0, lienzo.width, lienzo.height);
        if (lienzo) { lienzo.width = 0; lienzo.height = 0; }
        if (imagen) imagen.src = '';
        contexto = null;
        lienzo = null;
        imagen = null;
        captura.base64 = null;
      }
    };
    return captura;
  }

  /**
   * Lista de elementos tocables visibles, para que la IA elija UNO de ellos:
   * [{ id, texto, tipo, x, y, ancho, alto }] (posiciones relativas a la pantalla de la app).
   * También devuelve un mapa id → elemento para ubicar la respuesta.
   */
  function listarElementosTocables(raiz, esSensible) {
    const zona = raiz.getBoundingClientRect();
    const mapa = new Map();
    const lista = [];
    raiz.querySelectorAll('button, input, a, [role="button"]').forEach((el, indice) => {
      const r = el.getBoundingClientRect();
      const visible = r.width > 0 && r.bottom > zona.top && r.top < zona.bottom;
      if (!visible || el.closest('.sr-only')) return;
      const id = `e${indice + 1}`;
      const etiqueta = el.id ? raiz.querySelector(`label[for="${el.id}"]`) : null;
      const texto = el.tagName === 'INPUT'
        ? `${etiqueta ? etiqueta.textContent.trim() : el.placeholder || 'campo'}${esSensible(el) ? ' (dato oculto)' : ''}`
        : (el.getAttribute('aria-label') || el.textContent).trim().replace(/\s+/g, ' ').slice(0, 80);
      mapa.set(id, el);
      lista.push({
        id, texto, tipo: el.tagName === 'INPUT' ? 'campo' : 'boton',
        x: Math.round(r.left - zona.left), y: Math.round(r.top - zona.top),
        ancho: Math.round(r.width), alto: Math.round(r.height)
      });
    });
    return { lista, mapa };
  }

  window.PasoCaptura = Object.freeze({ capturar, listarElementosTocables, TAPADO });
})();
