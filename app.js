'use strict';
/*
 * app.js — El asistente "Paso a Paso" (app móvil PWA, con un teléfono simulado).
 *
 * MVP: una sola tienda (TiendaFácil). La arquitectura sigue siendo escalable:
 * guion genérico (guion.js) + un mapeador por tienda (tiendas.js; ejemplo de
 * una segunda tienda en futuro/mercadosur.js).
 *
 * Máquina de estados del asistente (estado.modo):
 *   inactivo ──Pedir ayuda──▶ preguntando ──elige "Zapatillas"──▶ guiando
 *   guiando ──llega a compra exitosa──▶ terminado
 * Banderas que pausan la guía sin perder el paso:
 *   estado.pausado      → pasarela de pago / banco (no mira)
 *   estado.escudoActivo → apareció un mensaje falso (modo escudo)
 *   estado.oculto       → la persona tocó "Ocultar"
 *   estado.errorActivo  → 'vista' | 'caida' | 'senal' (errores con voz calmada, sin códigos)
 *
 * Captura (arquitectura real): al tocar AYUDA la app toma una captura interna de la
 * pantalla, oculta los datos sensibles, se la pasa a la IA, recibe la instrucción y
 * BORRA la captura de inmediato. Nada se guarda. Nunca captura en la pasarela/banco.
 * En el prototipo: capturarPantalla() arma la estructura visible (sin imagen) y
 * borrarCaptura() la elimina; el panel de métricas cuenta tomadas/borradas/guardadas.
 *
 * Regla de oro: el asistente NUNCA toca ni compra por la persona. Solo indica.
 */
(function () {
  const { GUION, completarTexto } = window.PasoGuion;
  const { ocultarCamposSensibles, esDominioProtegido, obtenerDominio } = window.PasoPrivacidad;
  const Tiendas = window.PasoTiendas;

  const UMBRAL_CONFIANZA = 0.7;
  const MAX_ERRORES = 3;
  const DEMORA_MICROFONO_MS = 1500;
  const DURACION_BURBUJA_BREVE_MS = 6000;
  const DURACION_MIRANDO_MS = 1000;       // indicador "Mirando…" al tocar AYUDA
  const DEMORA_SENAL_SIMULADA_MS = 3000;  // en la demo, la señal "vuelve" sola
  const DESPLAZAMIENTO_MOVER_POR_MI = 160;
  const VIBRACION_ERROR = 120;
  const VIBRACION_ESCUDO = [150, 100, 150];
  const ESCALAS_TEXTO = { '1': '125%', '1.2': '150%', '1.4': '175%' }; // 20px, 24px, 28px
  const SELECTOR_ENFOCABLE = 'input:not([type="hidden"]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const SELECTOR_INTERACTIVO = 'button, a, input, select, textarea, [data-accion], [data-abrir-app]';
  const COLA = 16;          // largo de la colita del globo (px)
  const MARGEN = 8;         // separación mínima con bordes y con el contenido

  const MENSAJES = Object.freeze({
    bienvenida: 'Hola, soy Paso a Paso. Cuando no sepas qué hacer en una tienda, toca el botón azul que dice Pedir ayuda y yo te digo dónde tocar, de a un paso.',
    bienvenidaGlobo: 'Hola, soy Paso a Paso. Si no sabes qué hacer, toca Pedir ayuda.',
    oculto: 'Si me necesitas, toca AYUDA.',
    errorVista: 'No alcanzo a ver bien esa parte. Mueve la pantalla un poquito hacia arriba y la miramos de nuevo.',
    errorCaida: 'La página de la tienda se quedó pegada, pero quédate tranquila: tu dinero está a salvo. Toquemos la flechita redonda para recargar.',
    errorSenal: 'Se me fue la señal un segundo. No te preocupes, dame un momento y lo intentamos otra vez.',
    pregunta: '¿Qué quieres comprar?',
    error: 'Esa no era. No pasa nada, volvamos un paso atrás.',
    familiar: 'No estoy seguro de cómo ayudarte. ¿Quieres llamar a un familiar?',
    llamando: 'Llamando a tu familiar... (llamada simulada)',
    pausa: 'Aquí no miro. Recuerda: nunca compartas tu clave con nadie.',
    exito: '¡Lo lograste! Hiciste la compra por tu cuenta.',
    escudo: 'Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.',
    bloqueo: 'Lo bloqueé. Ese mensaje es falso: quería que mandaras tu dinero fuera de la tienda. Así se hacen las estafas.'
  });

  const $ = (selector) => document.querySelector(selector);
  /** Partes de la burbuja: se buscan cada vez porque la burbuja se vuelve a dibujar en cada paso. */
  const parte = (id) => document.getElementById(id);

  const ui = {
    incorporacion: $('#incorporacion'), incChat: $('#inc-chat'), incListo: $('#inc-listo'),
    contenido: $('#contenido'), pantallaApp: $('#pantalla-app'), barraNav: $('#barra-navegacion'),
    pagina: $('#pagina'), url: $('#url'),
    btnAyuda: $('#btn-ayuda'), btnAyudaTexto: $('#btn-ayuda-texto'), mirando: $('#mirando'),
    tarjeta: $('#tarjeta'), plantillaGlobo: $('#plantilla-globo'), plantillaEscudo: $('#plantilla-escudo'),
    spotlight: $('#spotlight'), metricas: $('#metricas'), ajustes: $('#ajustes'),
    metricasLista: $('#metricas-lista'), vistaIa: $('#vista-ia')
  };

  // Estado del asistente (un solo objeto, se cambia solo con las funciones de abajo)
  const estado = {
    tienda: null, modo: 'inactivo', indicePaso: 0,
    producto: 'zapatillas', pausado: false, escudoActivo: false, oculto: false,
    selectorActual: null, selectorPermitido: null, ultimaEstructura: null, respuestaPersona: '',
    vozActiva: true, vibracionActiva: true, ultimoHablado: '', temporizadorMicrofono: null,
    errorActivo: null, mirando: false,
    // Botón de ayuda: lado ('derecha' | 'izquierda') y altura elegida al arrastrarlo (null = abajo)
    ladoBoton: 'derecha', altoBoton: null
  };
  // Capturas simuladas: se cuentan las tomadas y las borradas. "guardadas" siempre queda vacío.
  let capturas = { tomadas: 0, borradas: 0 };
  const capturasGuardadas = Object.freeze([]);
  let metricas = crearMetricas('');

  /* ================= Métricas ================= */

  function crearMetricas(nombreTienda) {
    return {
      tienda: nombreTienda, inicio: null, fin: null, erroresPorPaso: {},
      repetir: 0, noEntiendo: 0, cayoEnFalso: false, escudoMostrado: false,
      camposOcultos: 0, llamadasFamiliar: 0
    };
  }

  function sumarMetrica(campo) {
    metricas = { ...metricas, [campo]: metricas[campo] + 1 };
  }

  function sumarError(pasoId) {
    const anteriores = metricas.erroresPorPaso[pasoId] || 0;
    metricas = { ...metricas, erroresPorPaso: { ...metricas.erroresPorPaso, [pasoId]: anteriores + 1 } };
    return anteriores + 1;
  }

  /* ================= Voz y vibración ================= */

  function elegirVoz() {
    if (!('speechSynthesis' in window)) return null;
    const voces = window.speechSynthesis.getVoices();
    const idioma = (v) => v.lang.replace('_', '-');
    for (const preferido of ['es-CL', 'es-ES', 'es-MX']) {
      const voz = voces.find((v) => idioma(v).startsWith(preferido));
      if (voz) return voz;
    }
    return voces.find((v) => idioma(v).startsWith('es')) || null;
  }

  /**
   * Lee en voz alta. La primera vez se llama dentro de un toque ("Empezar"),
   * como exige la política de autoplay de Chrome Android. Si Chrome aún no
   * cargó la lista de voces, se habla igual con lang es-CL (Chrome elige la
   * voz del sistema). Sin voces en el equipo, el asistente sigue solo con texto.
   */
  function hablar(texto) {
    estado.ultimoHablado = texto;
    if (!estado.vozActiva || !('speechSynthesis' in window)) return;
    try {
      const sintesis = window.speechSynthesis;
      // En Android, cancel() justo antes de speak() a veces descarta la frase
      if (sintesis.speaking || sintesis.pending) sintesis.cancel();
      const frase = new SpeechSynthesisUtterance(texto);
      const voz = elegirVoz();
      if (voz) frase.voice = voz;
      frase.lang = voz ? voz.lang : 'es-CL';
      frase.rate = 0.9;
      sintesis.speak(frase);
    } catch (error) {
      // Sin voz disponible: seguimos solo con texto
    }
  }

  function callar() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  /** Vibración breve. Si el equipo no vibra (o está desactivada), no pasa nada. */
  function vibrar(patron) {
    if (!estado.vibracionActiva || typeof navigator.vibrate !== 'function') return;
    try { navigator.vibrate(patron); } catch (error) { /* sin vibración */ }
  }

  /* ================= Lectura de la pantalla (simulación de la IA) ================= */

  function nombreDeCampo(campo) {
    const etiqueta = campo.id && ui.pagina.querySelector(`label[for="${campo.id}"]`);
    return etiqueta ? etiqueta.textContent.trim() : (campo.getAttribute('aria-label') || '');
  }

  function textoLimpio(elemento) {
    return elemento.textContent.trim().replace(/\s+/g, ' ');
  }

  function describirElemento(el) {
    const selector = el.id ? `#${el.id}` : null;
    if (el.matches('input')) {
      return { tipo: 'campo', tipoCampo: el.type, nombre: nombreDeCampo(el), autocompletar: el.autocomplete, valor: el.value, selector };
    }
    if (el.matches('[role="dialog"]')) return { tipo: 'dialogo', texto: textoLimpio(el), selector };
    if (el.matches('button')) return { tipo: 'boton', nombre: el.getAttribute('aria-label') || textoLimpio(el), selector };
    return { tipo: 'titulo', texto: textoLimpio(el) };
  }

  /** Lee la estructura de la pantalla (como lo haría el Servicio de Accesibilidad). */
  function leerEstructuraPagina() {
    const url = estado.tienda.url();
    const elementos = Array.from(ui.pagina.querySelectorAll('h1, h2, button, input, [role="dialog"]'))
      .map(describirElemento);
    return { url, dominio: obtenerDominio(url), elementos };
  }

  /**
   * Captura simulada de la pantalla: solo la estructura visible (sin imagen),
   * con los datos sensibles ya ocultos. En la app real sería una captura
   * interna que vive solo en memoria mientras la IA responde.
   */
  function capturarPantalla() {
    capturas = { ...capturas, tomadas: capturas.tomadas + 1 };
    return { momento: Date.now(), estructura: ocultarCamposSensibles(leerEstructuraPagina()) };
  }

  /** Borra la captura de inmediato: no queda copia en ningún lado. */
  function borrarCaptura(captura) {
    captura.estructura = null;
    capturas = { ...capturas, borradas: capturas.borradas + 1 };
  }

  /** Captura → oculta datos → "envía" a la IA → borra la captura. */
  function analizarPagina() {
    const captura = capturarPantalla();
    const estructura = captura.estructura;
    borrarCaptura(captura);
    estado.ultimaEstructura = estructura; // solo lo que la IA ya recibió, sin datos sensibles
    metricas = { ...metricas, camposOcultos: Math.max(metricas.camposOcultos, estructura.camposOcultos) };
    return estructura;
  }

  /**
   * interpretarPantalla(estructuraPagina, pasoGenerico)
   *
   * HOY (prototipo): usa el mapeador de la app (tiendas.js) para ubicar el
   * elemento del paso. Devuelve el mismo formato que devolvería la IA.
   *
   * VERSIÓN REAL (app Android):
   *  1. Un Servicio de Accesibilidad (AccessibilityService) lee el árbol de
   *     accesibilidad de la app de tienda que está en pantalla (nodos con rol,
   *     texto, etiqueta y posición). Nunca usa capturas de pantalla.
   *  2. Solo se activa en las apps de una LISTA PERMITIDA de tiendas; en
   *     correo, bancos y pasarelas de pago no lee nada.
   *  3. ocultarCamposSensibles() borra claves, tarjetas, RUT y CVV en el
   *     teléfono, antes de enviar nada.
   *  4. El árbol limpio y el paso genérico van a un modelo de IA, que responde JSON:
   *       { "paso": "agregar", "texto": "Toca el botón morado...", "selector": "nodo-42", "confianza": 0.92 }
   *  5. La burbuja y el resaltado se dibujan encima de la tienda con el
   *     permiso de superposición (SYSTEM_ALERT_WINDOW / TYPE_ACCESSIBILITY_OVERLAY).
   *  Si confianza < 0.7, el asistente no adivina: ofrece llamar a un familiar.
   *  La IA nunca inventa el camino: solo UBICA el paso que dice el guion.
   */
  function interpretarPantalla(estructuraPagina, pasoGenerico) {
    const mapeador = Tiendas.MAPEADORES[estructuraPagina.dominio];
    const ubicacion = mapeador ? mapeador(pasoGenerico.id) : null;
    const existe = Boolean(ubicacion && ui.pagina.querySelector(ubicacion.selector));
    return {
      paso: pasoGenerico.id,
      texto: completarTexto(ubicacion ? ubicacion.texto : pasoGenerico.texto, estado.producto),
      selector: existe ? ubicacion.selector : null,
      permitido: ubicacion && ubicacion.permitir ? ubicacion.permitir : null,
      confianza: existe ? 0.95 : 0.3
    };
  }

  /** Modo escudo: busca ventanas que piden transferir fuera de la tienda. */
  function detectarEstafa(estructuraPagina) {
    const sospechoso = estructuraPagina.elementos.find((e) =>
      e.tipo === 'dialogo' && /transfer/i.test(e.texto) && /(cuenta|descuento|oferta)/i.test(e.texto));
    return sospechoso ? sospechoso.selector : null;
  }

  /* ================= Ubicación de la burbuja (nunca tapa la tienda) ================= */

  let objetivoResaltado = null;
  let temporizadorBreve = null;
  let anclaActual = { ancla: null, modo: 'junto' };

  function seCruzan(a, b) {
    return a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;
  }

  function resolverAncla(ancla) {
    if (!ancla) return null;
    if (typeof ancla === 'string') return ui.pagina.querySelector(ancla) || document.querySelector(ancla);
    return ancla;
  }

  /**
   * Rectángulos de todo lo visible en la app: botones, campos, imágenes y cada
   * línea de texto. La burbuja no puede cruzarse con ninguno.
   */
  function obstaculosVisibles() {
    const zona = ui.pagina.getBoundingClientRect();
    const rects = [];
    const agregar = (r) => {
      const recortado = {
        top: Math.max(r.top, zona.top), bottom: Math.min(r.bottom, zona.bottom),
        left: Math.max(r.left, zona.left), right: Math.min(r.right, zona.right)
      };
      if (recortado.bottom > recortado.top && recortado.right > recortado.left) rects.push(recortado);
    };
    ui.pagina.querySelectorAll('button, input, select, textarea, a, svg, img').forEach((el) => {
      if (!el.closest('.sr-only')) agregar(el.getBoundingClientRect());
    });
    const recorrido = document.createTreeWalker(ui.pagina, NodeFilter.SHOW_TEXT);
    const rango = document.createRange();
    for (let nodo = recorrido.nextNode(); nodo; nodo = recorrido.nextNode()) {
      if (!nodo.textContent.trim() || nodo.parentElement.closest('.sr-only')) continue;
      rango.selectNodeContents(nodo);
      Array.from(rango.getClientRects()).forEach(agregar);
    }
    return rects;
  }

  function cabeSinTapar(candidato, zona, obstaculos) {
    const dentro = candidato.top >= zona.top + MARGEN / 2 && candidato.bottom <= zona.bottom - MARGEN / 2;
    return dentro && !obstaculos.some((o) => seCruzan(candidato, o));
  }

  /** Zona reservada fija sobre "PEDIR AYUDA": la app se achica para que nunca tape contenido. */
  function activarReserva(alto) {
    ui.contenido.style.setProperty('--reserva', `${Math.ceil(alto + COLA + MARGEN)}px`);
    ui.contenido.classList.add('con-reserva');
  }

  function desactivarReserva() {
    ui.contenido.classList.remove('con-reserva');
    ui.contenido.style.setProperty('--reserva', '0px');
  }

  /** Lleva el objetivo a la vista (sin gestos de la persona). alinearArriba: lo sube al borde superior. */
  function mostrarObjetivo(elemento, alinearArriba) {
    if (!ui.pagina.contains(elemento)) return;
    const zona = ui.pagina.getBoundingClientRect();
    const r = elemento.getBoundingClientRect();
    if (alinearArriba || r.top < zona.top) ui.pagina.scrollTop += r.top - (zona.top + MARGEN);
    else if (r.bottom > zona.bottom) ui.pagina.scrollTop += r.bottom - zona.bottom + MARGEN;
  }

  function fijarPosicion(conversacion, top, left, colaX, direccion) {
    const c = ui.contenido.getBoundingClientRect();
    conversacion.style.top = `${Math.round(top - c.top)}px`;
    conversacion.style.left = `${Math.round(left - c.left)}px`;
    conversacion.style.setProperty('--cola-x', `${Math.round(colaX)}px`);
    conversacion.classList.toggle('globo-abajo', direccion === 'abajo');
    conversacion.classList.toggle('globo-arriba', direccion === 'arriba');
  }

  /**
   * Algoritmo de ubicación:
   *  1. Debajo del objetivo, luego encima, sin cruzarse con texto ni botones.
   *  2. Lo mismo después de subir el objetivo al borde superior.
   *  3. Si ambas chocan: zona reservada fija sobre PEDIR AYUDA (la app se achica
   *     para que esa zona nunca tape contenido), con la colita hacia el objetivo.
   */
  function colocarBurbuja() {
    const conversacion = ui.tarjeta;
    if (conversacion.hidden) return desactivarReserva();
    desactivarReserva();
    const { ancla, modo } = anclaActual;
    const elemento = resolverAncla(ancla);
    const enPagina = Boolean(elemento && ui.pagina.contains(elemento));
    const ancho = conversacion.offsetWidth;
    const alto = conversacion.offsetHeight;
    const c = ui.contenido.getBoundingClientRect();
    const horizontal = (centroX) => {
      const left = Math.min(Math.max(centroX - ancho / 2, c.left + MARGEN), c.right - ancho - MARGEN);
      return { left, colaX: Math.min(Math.max(centroX - left, 28), ancho - 28) };
    };

    // Si ya estaba en la zona reservada para este mismo objetivo, no se vuelve a desplazar la página
    const yaReservada = conversacion.dataset.reservaPara && conversacion.dataset.reservaPara === String(ancla);
    delete conversacion.dataset.reservaPara;
    if (enPagina && modo !== 'pie') {
      for (const alinearArriba of yaReservada ? [false] : [false, true]) {
        mostrarObjetivo(elemento, alinearArriba);
        const zona = ui.pagina.getBoundingClientRect();
        const r = elemento.getBoundingClientRect();
        const { left, colaX } = horizontal(r.left + r.width / 2);
        const obstaculos = obstaculosVisibles();
        const abajo = { top: r.bottom + COLA, bottom: r.bottom + COLA + alto, left, right: left + ancho };
        if (cabeSinTapar(abajo, zona, obstaculos)) return fijarPosicion(conversacion, abajo.top, left, colaX, 'abajo');
        const arriba = { top: r.top - COLA - alto, bottom: r.top - COLA, left, right: left + ancho };
        if (cabeSinTapar(arriba, zona, obstaculos)) return fijarPosicion(conversacion, arriba.top, left, colaX, 'arriba');
      }
    }

    // Zona reservada sobre el botón AYUDA
    activarReserva(alto);
    if (typeof ancla === 'string') conversacion.dataset.reservaPara = ancla;
    if (enPagina) mostrarObjetivo(elemento, false);
    const zona = ui.pagina.getBoundingClientRect();
    const top = zona.bottom + COLA;
    const r = elemento ? elemento.getBoundingClientRect() : ui.btnAyuda.getBoundingClientRect();
    const objetivoAbajo = !elemento || r.top >= zona.bottom; // p. ej. la propia burbuja PEDIR AYUDA
    const { left, colaX } = horizontal(r.left + r.width / 2);
    fijarPosicion(conversacion, objetivoAbajo ? top - COLA : top, left, colaX, objetivoAbajo ? 'arriba' : 'abajo');
  }

  /* ================= Spotlight suave ================= */

  function resaltar(selector, opciones) {
    const { variante = 'guia', enfocar = true } = opciones || {};
    const elemento = selector && ui.pagina.querySelector(selector);
    if (!elemento) return ocultarResaltado();
    objetivoResaltado = elemento;
    ui.spotlight.hidden = false;
    ui.spotlight.dataset.objetivo = selector;
    ui.spotlight.classList.toggle('spotlight-alerta', variante === 'alerta');
    posicionarResaltado();
    if (enfocar) enfocarDentro(elemento);
  }

  function enfocarDentro(elemento) {
    const destino = elemento.matches(SELECTOR_ENFOCABLE) ? elemento : elemento.querySelector(SELECTOR_ENFOCABLE);
    if (destino) destino.focus({ preventScroll: true });
  }

  function ocultarResaltado() {
    objetivoResaltado = null;
    ui.spotlight.hidden = true;
    delete ui.spotlight.dataset.objetivo;
  }

  /** El resaltado vive dentro de la pantalla del teléfono: coordenadas relativas a ella. */
  function posicionarResaltado() {
    if (!objetivoResaltado || ui.spotlight.hidden) return;
    const margen = 5;
    const r = objetivoResaltado.getBoundingClientRect();
    const c = ui.contenido.getBoundingClientRect();
    Object.assign(ui.spotlight.style, {
      top: `${r.top - c.top - margen}px`, left: `${r.left - c.left - margen}px`,
      width: `${r.width + margen * 2}px`, height: `${r.height + margen * 2}px`
    });
  }

  function seguirResaltado() {
    posicionarResaltado();
    window.requestAnimationFrame(seguirResaltado);
  }

  /** Tras redibujar la app, el elemento es nuevo: hay que volver a ubicarlo. */
  function reubicarResaltado() {
    if (!ui.spotlight.hidden && ui.spotlight.dataset.objetivo) {
      const selector = ui.spotlight.dataset.objetivo;
      const variante = ui.spotlight.classList.contains('spotlight-alerta') ? 'alerta' : 'guia';
      resaltar(selector, { variante, enfocar: false });
    }
    colocarBurbuja();
  }

  /* ================= Burbuja flotante PEDIR AYUDA ================= */

  /**
   * PEDIR AYUDA aparece SOLO dentro de la tienda (EN PAUSA en la pasarela de
   * pago). En la pantalla de inicio Paso a Paso es un ícono de app. Vive en su
   * propia franja inferior, así que nunca tapa botones ni texto.
   */
  function actualizarBurbuja() {
    const app = estado.tienda;
    const enTienda = Boolean(app && app.esTienda && !ui.pantallaApp.hidden);
    ui.contenido.classList.toggle('con-franja-ayuda', enTienda);
    ui.btnAyuda.hidden = !enTienda || estado.escudoActivo;
    ui.btnAyuda.classList.toggle('btn-ayuda-pausa', Boolean(estado.pausado));
    ui.btnAyudaTexto.textContent = estado.pausado ? 'EN PAUSA' : 'AYUDA';
    ui.btnAyuda.setAttribute('aria-label', estado.pausado ? 'Paso a Paso en pausa' : 'AYUDA');
    ui.contenido.classList.toggle('guiando', estado.modo === 'guiando');
    if (enTienda) evitarQueElBotonTape();
  }

  /* ---------- Posición del botón de ayuda ---------- */

  function aplicarPosicionBoton() {
    const boton = ui.btnAyuda;
    boton.classList.toggle('lado-izquierda', estado.ladoBoton === 'izquierda');
    boton.style.top = estado.altoBoton === null ? '' : `${estado.altoBoton}px`;
    boton.style.bottom = estado.altoBoton === null ? '' : 'auto';
    boton.style.left = '';
    boton.style.right = '';
    document.querySelectorAll('.btn-lado').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.lado === estado.ladoBoton)));
  }

  /** ¿El botón se cruza con un precio, un botón o "Agregar al carrito" visibles? */
  function botonTapaAlgo() {
    const a = ui.btnAyuda.getBoundingClientRect();
    const zona = ui.pagina.getBoundingClientRect();
    return Array.from(ui.pagina.querySelectorAll('button, input, .precio, .precio-grande')).some((el) => {
      const r = el.getBoundingClientRect();
      const visible = { left: r.left, right: r.right, top: Math.max(r.top, zona.top), bottom: Math.min(r.bottom, zona.bottom) };
      return visible.bottom > visible.top && seCruzan(a, visible);
    });
  }

  /**
   * Alternativa sin arrastre (WCAG 2.5.7): si el botón tapa algo, se aparta solo
   * al otro lado; si igual tapa, vuelve a su franja de abajo (que nunca tapa nada).
   */
  function evitarQueElBotonTape() {
    if (ui.btnAyuda.hidden || !botonTapaAlgo()) return;
    estado.ladoBoton = estado.ladoBoton === 'derecha' ? 'izquierda' : 'derecha';
    aplicarPosicionBoton();
    if (!botonTapaAlgo()) return;
    estado.altoBoton = null;
    aplicarPosicionBoton();
  }

  function cambiarLadoBoton(lado) {
    estado.ladoBoton = lado;
    estado.altoBoton = null;
    aplicarPosicionBoton();
    colocarBurbuja();
  }

  /** Teclado virtual (visualViewport) y giro del teléfono: el botón sube sobre el teclado. */
  function ajustarAlTeclado() {
    const vista = window.visualViewport;
    const teclado = vista ? Math.max(0, window.innerHeight - vista.height - vista.offsetTop) : 0;
    ui.contenido.style.setProperty('--teclado', `${teclado > 80 ? Math.round(teclado) : 0}px`);
    aplicarPosicionBoton();
    evitarQueElBotonTape();
  }

  /*
   * Arrastre OPCIONAL con efecto imán: si la persona lo arrastra, al soltarlo se
   * pega suavemente al borde izquierdo o derecho más cercano. Nunca es necesario:
   * en Ajustes se elige el lado con un toque.
   */
  let arrastre = null;
  let ignorarProximoClic = false;

  function alEmpezarArrastre(evento) {
    arrastre = { x: evento.clientX, y: evento.clientY, activo: false };
  }

  function alArrastrar(evento) {
    if (!arrastre) return;
    const distancia = Math.hypot(evento.clientX - arrastre.x, evento.clientY - arrastre.y);
    if (!arrastre.activo && distancia < 12) return;
    if (!arrastre.activo) {
      arrastre.activo = true;
      ui.btnAyuda.classList.add('arrastrando');
      ui.btnAyuda.setPointerCapture(evento.pointerId);
    }
    const c = ui.contenido.getBoundingClientRect();
    const b = ui.btnAyuda.getBoundingClientRect();
    Object.assign(ui.btnAyuda.style, {
      left: `${evento.clientX - c.left - b.width / 2}px`, right: 'auto',
      top: `${evento.clientY - c.top - b.height / 2}px`, bottom: 'auto'
    });
  }

  function alSoltarArrastre(evento) {
    if (!arrastre) return;
    const eraArrastre = arrastre.activo;
    arrastre = null;
    if (!eraArrastre) return;
    // El clic que sigue al arrastre no cuenta; si no llega (se soltó fuera), el aviso caduca solo
    ignorarProximoClic = true;
    window.setTimeout(() => { ignorarProximoClic = false; }, 0);
    ui.btnAyuda.classList.remove('arrastrando');
    const c = ui.contenido.getBoundingClientRect();
    const b = ui.btnAyuda.getBoundingClientRect();
    const zona = ui.pagina.getBoundingClientRect();
    estado.ladoBoton = evento.clientX < c.left + c.width / 2 ? 'izquierda' : 'derecha';
    const top = Math.min(Math.max(b.top - c.top, zona.top - c.top), c.height - b.height - 8);
    estado.altoBoton = Math.round(top);
    aplicarPosicionBoton();
    evitarQueElBotonTape();
    colocarBurbuja();
  }

  /** Indicador breve "Mirando…" junto al botón (o al ícono del inicio) mientras se analiza la captura. */
  function mostrarMirando(ancla, luego) {
    const elemento = resolverAncla(ancla) || ui.btnAyuda;
    const r = elemento.getBoundingClientRect();
    const c = ui.contenido.getBoundingClientRect();
    estado.mirando = true;
    ui.mirando.hidden = false;
    const ancho = ui.mirando.offsetWidth;
    ui.mirando.style.top = `${Math.max(4, r.top - c.top - ui.mirando.offsetHeight - 6)}px`;
    ui.mirando.style.left = `${Math.min(Math.max(4, r.left - c.left + r.width / 2 - ancho / 2), c.width - ancho - 4)}px`;
    window.setTimeout(() => {
      estado.mirando = false;
      ui.mirando.hidden = true;
      luego();
    }, DURACION_MIRANDO_MS);
  }

  /** Dónde "vive" el asistente en la pantalla actual: la burbuja flotante o el ícono de inicio. */
  function anclaDelAsistente() {
    return estado.tienda && estado.tienda.esInicio ? '#app-pasoapaso' : ui.btnAyuda;
  }

  /* ================= La burbuja del asistente (una sola a la vez) ================= */

  /** Elimina del DOM la burbuja anterior (y sus botones) y dibuja una nueva desde la plantilla. */
  function dibujarDesdePlantilla(plantilla) {
    window.clearTimeout(temporizadorBreve);
    // El escudo es un alertdialog: no debe quedar dentro de una región "status"
    const esEscudo = plantilla === ui.plantillaEscudo;
    if (esEscudo) {
      ui.tarjeta.removeAttribute('role');
      ui.tarjeta.removeAttribute('aria-live');
    } else {
      ui.tarjeta.setAttribute('role', 'status');
      ui.tarjeta.setAttribute('aria-live', 'polite');
    }
    ui.tarjeta.replaceChildren(plantilla.content.cloneNode(true));
    ui.tarjeta.hidden = false;
    ui.tarjeta.classList.remove('aparecer');
    void ui.tarjeta.offsetWidth; // reinicia la transición suave
    ui.tarjeta.classList.add('aparecer');
  }

  function dibujarPuntos(actual, total) {
    parte('progreso-puntos').replaceChildren(...Array.from({ length: total }, (_, i) => {
      const punto = document.createElement('span');
      punto.className = i < actual ? 'punto hecho' : i === actual ? 'punto actual' : 'punto';
      return punto;
    }));
  }

  function dibujarOpciones(opciones) {
    parte('tarjeta-opciones').replaceChildren(...opciones.map(({ etiqueta, alTocar, nombreAccesible }) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'btn-opcion';
      boton.textContent = etiqueta;
      if (nombreAccesible) boton.setAttribute('aria-label', nombreAccesible);
      boton.addEventListener('click', alTocar);
      return boton;
    }));
  }

  function mostrarTexto(id, texto) {
    const nodo = parte(id);
    nodo.hidden = !texto;
    nodo.textContent = texto;
  }

  /**
   * Muestra la burbuja del asistente junto a su ancla.
   * alerta: naranjo con ⚠ y "Cuidado". persona: respuesta de la persona (globo claro).
   * breve: se cierra sola después de unos segundos.
   */
  function mostrarTarjeta({
    texto, aviso = '', progreso = '', conAcciones = true, opciones = [], alerta = false,
    ancla = null, modo = 'junto', persona = '', privacidad = '', breve = false
  }) {
    dibujarDesdePlantilla(ui.plantillaGlobo);
    parte('globo').classList.toggle('globo-alerta', alerta);
    parte('globo-alerta-titulo').hidden = !alerta;
    mostrarTexto('tarjeta-aviso', aviso);
    parte('tarjeta-texto').textContent = texto;
    parte('progreso-fila').hidden = !progreso;
    parte('tarjeta-progreso').textContent = progreso;
    if (progreso && estado.modo === 'guiando') dibujarPuntos(estado.indicePaso, GUION.length);
    mostrarTexto('tarjeta-privacidad', privacidad);
    mostrarTexto('globo-persona', persona);
    parte('tarjeta-acciones').hidden = !conAcciones;
    dibujarOpciones(opciones);
    actualizarBurbuja();
    anclaActual = { ancla, modo };
    colocarBurbuja();
    if (breve) {
      temporizadorBreve = window.setTimeout(() => ocultarTarjeta(), DURACION_BURBUJA_BREVE_MS);
    }
  }

  function ocultarTarjeta() {
    window.clearTimeout(temporizadorBreve);
    ui.tarjeta.hidden = true;
    ui.tarjeta.replaceChildren();
    desactivarReserva();
  }

  /** Cambia el tamaño de la burbuja (aviso, explicación...) y vuelve a ubicarla. */
  function actualizarParte(id, texto) {
    if (!parte(id)) return;
    mostrarTexto(id, texto);
    colocarBurbuja();
  }

  function textoProgreso() {
    return `Paso ${Math.min(estado.indicePaso + 1, GUION.length)} de ${GUION.length}`;
  }

  /* ================= Flujo principal ================= */

  function alTocarPedirAyuda() {
    const app = estado.tienda;
    if (ignorarProximoClic) { ignorarProximoClic = false; return; } // venía de un arrastre
    if (!app || !(app.esTienda || app.esInicio) || estado.mirando) return;
    if (estado.escudoActivo) return parte('btn-escudo-cerrar').focus();
    estado.oculto = false;
    // En la pasarela de pago / banco: nunca se captura la pantalla
    if (estado.pausado || esDominioProtegido(app.url())) return pausarPorPrivacidad();
    if (!navigator.onLine) return sinSenal();
    mostrarMirando(anclaDelAsistente(), () => {
      // Si mientras "miraba" la persona llegó a la pasarela o cambió de app, no se captura nada
      const actual = estado.tienda;
      if (!actual || !(actual.esTienda || actual.esInicio)) return;
      if (estado.pausado || esDominioProtegido(actual.url())) return pausarPorPrivacidad();
      analizarPagina(); // captura → oculta datos → IA → borra la captura
      if (estado.modo === 'guiando') mostrarPasoActual({ hablarDeNuevo: true });
      else preguntarQueComprar();
    });
  }

  function preguntarQueComprar() {
    estado.modo = 'preguntando';
    ocultarResaltado();
    mostrarTarjeta({
      texto: MENSAJES.pregunta,
      conAcciones: false,
      ancla: anclaDelAsistente(),
      opciones: [
        { etiqueta: 'Zapatillas', alTocar: () => empezarGuia('zapatillas', 'Zapatillas') },
        { etiqueta: '🎤 Decirlo con mi voz', nombreAccesible: 'Decir con mi voz lo que quiero comprar', alTocar: escucharMicrofono }
      ]
    });
    hablar(MENSAJES.pregunta);
    parte('tarjeta-opciones').querySelector('button').focus();
  }

  /** Micrófono simulado: solo escucha al apretar el botón y lo muestra. */
  function escucharMicrofono(evento) {
    evento.currentTarget.disabled = true;
    parte('escuchando').hidden = false;
    colocarBurbuja();
    callar();
    estado.temporizadorMicrofono = window.setTimeout(() => {
      estado.temporizadorMicrofono = null;
      if (estado.modo === 'preguntando') empezarGuia('zapatillas', '🎤 zapatillas');
    }, DEMORA_MICROFONO_MS);
  }

  /** Si la persona ya avanzó sola, el asistente parte desde donde está. */
  function pasoSegunPantalla(app) {
    const indice = (id) => GUION.findIndex((p) => p.id === id);
    if (!app.esTienda) return indice('abrirTienda');
    const e = app.estado();
    const mapa = {
      inicio: indice('buscar'),
      resultados: indice('elegirProducto'),
      ficha: e.carrito.length ? indice('irCarrito') : e.talla ? indice('agregar') : indice('elegirTalla'),
      carrito: e.carrito.length ? indice('pagar') : indice('buscar'),
      pago: e.pagado ? indice('confirmar') : indice('pagarBanco')
    };
    return mapa[e.pantalla] !== undefined ? mapa[e.pantalla] : indice('buscar');
  }

  /** respuesta: lo que la persona eligió o dijo, se muestra como su globo de chat. */
  function empezarGuia(producto, respuesta) {
    estado.modo = 'guiando';
    estado.producto = producto;
    estado.respuestaPersona = respuesta || '';
    estado.indicePaso = pasoSegunPantalla(estado.tienda);
    metricas = { ...metricas, inicio: metricas.inicio || Date.now() };
    analizarPagina();
    mostrarPasoActual();
  }

  function mostrarPasoActual({ aviso = '', hablarDeNuevo = true } = {}) {
    if (estado.escudoActivo || estado.pausado || estado.oculto) return;
    const paso = GUION[estado.indicePaso];
    if (!paso) return;
    const resultado = interpretarPantalla(estado.ultimaEstructura || analizarPagina(), paso);
    if (resultado.confianza < UMBRAL_CONFIANZA) return ofrecerFamiliar();
    estado.selectorActual = resultado.selector;
    estado.selectorPermitido = resultado.permitido;
    const ocultos = estado.ultimaEstructura ? estado.ultimaEstructura.camposOcultos : 0;
    const persona = estado.respuestaPersona;
    estado.respuestaPersona = ''; // la respuesta de la persona se ve solo una vez
    mostrarTarjeta({
      texto: resultado.texto, aviso, progreso: textoProgreso(), ancla: resultado.selector, persona,
      privacidad: ocultos ? `Oculté ${ocultos} datos privados antes de leer esta pantalla.` : ''
    });
    resaltar(resultado.selector);
    if (hablarDeNuevo) hablar(aviso ? `${aviso} ${resultado.texto}` : resultado.texto);
  }

  /** Avanza si la acción de la app corresponde al paso actual (o a uno siguiente). */
  function avanzarSiCorresponde(accion) {
    if (!accion) return false;
    const encontrado = GUION.findIndex((p, i) => i >= estado.indicePaso && p.accionEsperada === accion);
    if (encontrado === -1) return false;
    estado.indicePaso = encontrado + 1;
    return true;
  }

  function finalizarCompra() {
    estado.modo = 'terminado';
    estado.selectorActual = null;
    metricas = { ...metricas, fin: Date.now() };
    ocultarResaltado();
    // En la zona reservada: nunca tapa el texto de confirmación; la colita apunta al título
    mostrarTarjeta({ texto: MENSAJES.exito, progreso: 'Compra terminada', conAcciones: false, ancla: 'h1', modo: 'pie' });
    hablar(MENSAJES.exito);
  }

  /** La app avisa cada vez que cambia algo en pantalla. */
  function alCambiarTienda(accion) {
    const app = estado.tienda;
    const url = app.url();
    ui.url.value = url;
    if (esDominioProtegido(url)) {
      if (estado.modo === 'guiando') avanzarSiCorresponde(accion);
      return pausarPorPrivacidad();
    }
    const veniaDePausa = estado.pausado;
    estado.pausado = false;
    if (veniaDePausa && estado.modo !== 'guiando') ocultarTarjeta();
    actualizarBurbuja();
    if (!app.esTienda && !app.esInicio) return;
    if (app.estado().caida) return paginaCaida();
    if (estado.errorActivo === 'caida') return recuperarDeError();
    const estructura = analizarPagina();
    const guiando = estado.modo === 'guiando';
    const avanzo = guiando && avanzarSiCorresponde(accion);
    const selectorEstafa = detectarEstafa(estructura);
    if (selectorEstafa && !estado.escudoActivo) return activarEscudo(selectorEstafa);
    if (!guiando) return colocarBurbuja();
    if (app.esTienda && app.estado().pantalla === 'exito') return finalizarCompra();
    // Al volver de la pasarela, el asistente se reactiva solo para el último paso
    if (avanzo || veniaDePausa) return mostrarPasoActual();
    if (estado.selectorActual && !ui.pagina.querySelector(estado.selectorActual)) {
      // La persona cambió de pantalla por su cuenta: el guion se reubica sin contar error
      estado.indicePaso = pasoSegunPantalla(app);
      return mostrarPasoActual();
    }
    reubicarResaltado();
  }

  /* ================= Errores y ayuda ================= */

  function alClicEnPagina(evento) {
    if (evento.target.closest('[data-falso]')) return bloquearMensajeFalso(evento);
    if (estado.modo !== 'guiando' || estado.pausado || estado.oculto) return;
    const esInteractivo = evento.target.closest(SELECTOR_INTERACTIVO);
    if (!esInteractivo) return; // tocar un espacio vacío no cuenta como error
    if (estado.escudoActivo) return detenerEvento(evento);
    const objetivo = estado.selectorActual && ui.pagina.querySelector(estado.selectorActual);
    if (objetivo && objetivo.contains(evento.target)) return;
    const permitido = estado.selectorPermitido && ui.pagina.querySelector(estado.selectorPermitido);
    if (permitido && permitido.contains(evento.target)) return; // p. ej. cambiar de talla o corregir un dato
    detenerEvento(evento);
    registrarToqueIncorrecto();
  }

  function detenerEvento(evento) {
    evento.preventDefault();
    evento.stopImmediatePropagation();
  }

  function registrarToqueIncorrecto() {
    const paso = GUION[estado.indicePaso];
    const errores = sumarError(paso.id);
    vibrar(VIBRACION_ERROR);
    if (errores >= MAX_ERRORES) return ofrecerFamiliar();
    mostrarPasoActual({ aviso: MENSAJES.error });
  }

  function ofrecerFamiliar() {
    mostrarTarjeta({
      texto: MENSAJES.familiar,
      progreso: textoProgreso(),
      ancla: estado.selectorActual,
      opciones: [
        { etiqueta: '📞 Llamar a un familiar', alTocar: llamarFamiliar },
        { etiqueta: 'Seguir intentando', alTocar: () => mostrarPasoActual() }
      ]
    });
    hablar(MENSAJES.familiar);
  }

  function llamarFamiliar() {
    sumarMetrica('llamadasFamiliar');
    actualizarParte('tarjeta-aviso', MENSAJES.llamando);
    hablar(MENSAJES.llamando);
  }

  function repetir() {
    sumarMetrica('repetir');
    if (estado.modo === 'guiando' && !estado.pausado && GUION[estado.indicePaso]) {
      resaltar(estado.selectorActual, { enfocar: false });
    }
    hablar(estado.ultimoHablado || parte('tarjeta-texto').textContent);
  }

  function noEntiendo() {
    sumarMetrica('noEntiendo');
    const paso = GUION[estado.indicePaso];
    const explicacion = estado.modo === 'guiando' && paso
      ? completarTexto(paso.explicacion, estado.producto)
      : 'Toca Pedir ayuda y te digo qué hacer.';
    actualizarParte('tarjeta-explicacion', explicacion);
    hablar(explicacion);
  }

  function cerrarAsistente() {
    window.clearTimeout(estado.temporizadorMicrofono);
    estado.temporizadorMicrofono = null;
    estado.oculto = false;
    estado.modo = 'inactivo';
    estado.selectorActual = null;
    ocultarTarjeta();
    ocultarResaltado();
    callar();
    actualizarBurbuja();
  }

  /**
   * "Ocultar": la ayuda se aparta, pero nunca desaparece sin decir cómo volver.
   * Si estaba guiando, recuerda el paso: Pedir ayuda lo retoma.
   */
  function ocultarAsistente() {
    window.clearTimeout(estado.temporizadorMicrofono);
    ocultarResaltado();
    callar();
    if (estado.modo === 'guiando') estado.oculto = true;
    else estado.modo = 'inactivo';
    mostrarTarjeta({ texto: MENSAJES.oculto, conAcciones: false, ancla: anclaDelAsistente(), breve: true });
    hablar(MENSAJES.oculto);
  }

  /* ================= Errores: voz calmada, sin códigos y sin culpar a la persona ================= */
  // Usan la burbuja azul (no la de alerta): no son peligros.

  /** Después de un error, todo vuelve a donde estaba. */
  function recuperarDeError() {
    estado.errorActivo = null;
    if (estado.modo === 'guiando') {
      analizarPagina();
      mostrarPasoActual();
    } else if (estado.modo === 'preguntando') {
      preguntarQueComprar(); // se vuelve a hacer la misma pregunta
    } else {
      ocultarTarjeta();
      ocultarResaltado();
    }
  }

  /** 1. La IA no entiende la pantalla (zoom o imagen cortada). "Mover por mí" evita el gesto. */
  function errorNoSeVe() {
    estado.errorActivo = 'vista';
    ocultarResaltado();
    mostrarTarjeta({
      texto: MENSAJES.errorVista, ancla: anclaDelAsistente(),
      opciones: [{ etiqueta: 'Mover por mí', alTocar: moverPorMi }]
    });
    hablar(MENSAJES.errorVista);
  }

  function moverPorMi() {
    ui.pagina.scrollTop += DESPLAZAMIENTO_MOVER_POR_MI;
    recuperarDeError();
  }

  /** 2. La página de la tienda se cayó: se resalta la flechita redonda para recargar. */
  function paginaCaida() {
    estado.errorActivo = 'caida';
    estado.selectorActual = '#tf-recargar'; // durante la guía, solo ese toque está permitido
    estado.selectorPermitido = null;
    mostrarTarjeta({ texto: MENSAJES.errorCaida, ancla: '#tf-recargar' });
    resaltar('#tf-recargar');
    hablar(MENSAJES.errorCaida);
  }

  /** 3. Sin internet o falla de la app: se reintenta solo cuando vuelve la conexión. */
  function sinSenal() {
    if (estado.escudoActivo) return; // la alerta de estafa es más importante: no se reemplaza
    estado.errorActivo = 'senal';
    ocultarResaltado();
    mostrarTarjeta({ texto: MENSAJES.errorSenal, conAcciones: false, ancla: anclaDelAsistente() });
    hablar(MENSAJES.errorSenal);
  }

  function alVolverLaSenal() {
    if (estado.errorActivo === 'senal') recuperarDeError();
  }

  function alPerderLaSenal() {
    const enUso = estado.modo === 'guiando' || estado.modo === 'preguntando';
    if (enUso && !estado.pausado && !ui.pantallaApp.hidden) sinSenal();
  }

  /** Botones "Simular error" del panel de métricas (para el jurado). */
  function simularError(tipo) {
    cerrarModal(ui.metricas);
    if (tipo === 'vista') return errorNoSeVe();
    if (tipo === 'senal') {
      sinSenal();
      window.setTimeout(alVolverLaSenal, DEMORA_SENAL_SIMULADA_MS); // en la demo, la señal vuelve sola
      return;
    }
    if (!estado.tienda.esTienda) abrirApp('tiendafacil');
    estado.tienda.simularCaida();
  }

  /* ================= Privacidad: pausa en la pasarela de pago ================= */

  function pausarPorPrivacidad() {
    estado.pausado = true;
    ocultarResaltado();
    // Alerta compacta (sin fila de botones): en la pasarela el asistente no mira ni desplaza
    // la pantalla, así que la zona reservada debe ser chica para no esconder el botón del banco.
    mostrarTarjeta({ texto: MENSAJES.pausa, alerta: true, conAcciones: false, ancla: ui.btnAyuda });
    hablar(`Cuidado. ${MENSAJES.pausa}`);
  }

  /* ================= Modo escudo ================= */

  function activarEscudo(selector) {
    estado.escudoActivo = true;
    metricas = { ...metricas, escudoMostrado: true };
    dibujarDesdePlantilla(ui.plantillaEscudo);
    actualizarBurbuja();
    anclaActual = { ancla: selector, modo: 'junto' };
    colocarBurbuja();
    vibrar(VIBRACION_ESCUDO);
    resaltar(selector, { variante: 'alerta', enfocar: false });
    hablar(`${MENSAJES.escudo} No transfieras fuera de la tienda. No entregues claves. Si dudas, llama a un familiar.`);
    parte('btn-escudo-cerrar').focus();
  }

  function bloquearMensajeFalso(evento) {
    detenerEvento(evento);
    metricas = { ...metricas, cayoEnFalso: true };
    if (!estado.escudoActivo) activarEscudo('[data-falso]');
    vibrar(VIBRACION_ESCUDO);
    actualizarParte('escudo-bloqueo', MENSAJES.bloqueo);
    hablar(MENSAJES.bloqueo);
  }

  function cerrarEscudo() {
    estado.escudoActivo = false;
    ocultarTarjeta();
    ocultarResaltado();
    estado.tienda.cerrarOfertaFalsa();
    analizarPagina();
    actualizarBurbuja();
    if (estado.modo === 'guiando') mostrarPasoActual();
    else ui.btnAyuda.focus();
  }

  /* ================= Apps del teléfono ================= */

  /** Abre una app del teléfono simulado. La guía en curso se reubica sola. */
  function abrirApp(idApp) {
    if (estado.tienda) estado.tienda.destruir();
    Object.assign(estado, { pausado: false, escudoActivo: false, ultimaEstructura: null });
    ui.pagina.scrollTop = 0;
    // Fuera de una guía en curso, cualquier burbuja anterior se cierra al cambiar de app
    if (estado.modo !== 'guiando') cerrarAsistente();
    const app = Tiendas.montar(idApp, ui.pagina, alCambiarTienda, { alAbrirApp });
    estado.tienda = app;
    ui.url.hidden = Boolean(app.esInicio); // la pantalla de inicio no tiene dirección
    if (app.esTienda) metricas = { ...metricas, tienda: app.nombre };
    app.iniciar();
    actualizarBurbuja();
  }

  /** Tocar un ícono de la pantalla de inicio. Abrir la tienda completa el paso 1. */
  function alAbrirApp(idApp) {
    if (idApp === 'pasoapaso') return alTocarPedirAyuda(); // el ícono de Paso a Paso en el inicio
    if (estado.modo === 'guiando') avanzarSiCorresponde('abrir-tienda');
    abrirApp(idApp);
  }

  function volverAlInicio() {
    if (!ui.metricas.hidden) cerrarModal(ui.metricas);
    abrirApp('inicio');
  }

  /* ================= Ajustes, métricas y modales ================= */

  function cambiarTamanoTexto(boton) {
    document.documentElement.style.fontSize = ESCALAS_TEXTO[boton.dataset.escala];
    document.querySelectorAll('.btn-texto').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
  }

  function alternarOpcion(boton, campo, nombre) {
    estado[campo] = !estado[campo];
    boton.setAttribute('aria-pressed', String(estado[campo]));
    boton.textContent = `${nombre}: ${estado[campo] ? 'sí' : 'no'}`;
    if (campo === 'vozActiva' && !estado.vozActiva) callar();
  }

  function formatearDuracion(ms) {
    const segundos = Math.round(ms / 1000);
    return `${Math.floor(segundos / 60)} min ${segundos % 60} s`;
  }

  function filaMetrica(termino, valor) {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = termino;
    dd.textContent = valor;
    return [dt, dd];
  }

  function dibujarMetricas() {
    const m = metricas;
    const tiempo = m.inicio ? formatearDuracion((m.fin || Date.now()) - m.inicio) : 'Aún no empieza';
    const errores = GUION.map((p) => `${p.id}: ${m.erroresPorPaso[p.id] || 0}`).join(' · ');
    const filas = [
      ['Tienda usada', m.tienda || 'Ninguna todavía'],
      ['Tiempo total', tiempo + (m.inicio && !m.fin ? ' (en curso)' : '')],
      ['Errores por paso', errores],
      ['Veces que tocó "Repetir"', String(m.repetir)],
      ['Veces que tocó "No entiendo"', String(m.noEntiendo)],
      ['Llamadas a familiar (simuladas)', String(m.llamadasFamiliar)],
      ['Modo escudo mostrado', m.escudoMostrado ? 'Sí' : 'No'],
      ['Cayó en el mensaje falso', m.cayoEnFalso ? 'Sí (bloqueado)' : 'No'],
      ['Datos ocultos', `${m.camposOcultos} campos`],
      ['Capturas', `Capturas tomadas: ${capturas.tomadas} · Capturas borradas: ${capturas.borradas} · Guardadas: ${capturasGuardadas.length}`]
    ];
    ui.metricasLista.replaceChildren(...filas.flatMap(([t, v]) => filaMetrica(t, v)));
    const campos = estado.ultimaEstructura
      ? estado.ultimaEstructura.elementos.filter((e) => e.tipo === 'campo')
      : [];
    ui.vistaIa.textContent = campos.length
      ? JSON.stringify(campos.map(({ nombre, valor }) => ({ nombre, valor })), null, 2)
      : '(En esta pantalla no hay campos de formulario)';
  }

  let focoAntesDelModal = null;

  function modalAbierto() {
    if (!ui.metricas.hidden) return ui.metricas;
    if (!ui.ajustes.hidden) return ui.ajustes;
    return null;
  }

  function abrirModal(modal, selectorFoco) {
    focoAntesDelModal = document.activeElement;
    modal.hidden = false;
    modal.querySelector(selectorFoco).focus();
  }

  function cerrarModal(modal) {
    modal.hidden = true;
    if (focoAntesDelModal && document.contains(focoAntesDelModal)) focoAntesDelModal.focus();
  }

  function abrirMetricas() {
    if (!ui.ajustes.hidden) ui.ajustes.hidden = true;
    dibujarMetricas();
    abrirModal(ui.metricas, '#btn-metricas-cerrar');
  }

  /** Mantiene el foco de teclado dentro del modal abierto. */
  function atraparFoco(evento, modal) {
    const enfocables = Array.from(modal.querySelectorAll('button, [tabindex="0"]'));
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (!modal.contains(document.activeElement)) {
      evento.preventDefault();
      primero.focus();
    } else if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  function alPresionarTecla(evento) {
    const modal = modalAbierto();
    if (evento.key === 'Escape' && modal) return cerrarModal(modal);
    if (evento.key === 'Tab' && modal) return atraparFoco(evento, modal);
    const escribiendo = evento.target.closest && evento.target.closest('input, textarea, select');
    const tecla = evento.key && evento.key.toLowerCase();
    const sinModificador = !evento.ctrlKey && !evento.metaKey && !evento.altKey;
    if (tecla === 'm' && !escribiendo && sinModificador && !ui.pantallaApp.hidden) {
      if (ui.metricas.hidden) abrirMetricas();
      else cerrarModal(ui.metricas);
    }
  }

  function reiniciarDemo() {
    cerrarModal(ui.metricas);
    cerrarAsistente();
    metricas = crearMetricas('');
    capturas = { tomadas: 0, borradas: 0 };
    abrirApp('inicio');
  }

  /* ================= Incorporación (pantalla 0) ================= */

  function abrirEnlaceDelFamiliar() {
    ui.incChat.hidden = true;
    ui.incListo.hidden = false;
    $('#inc-listo-titulo').focus();
  }

  function terminarIncorporacion() {
    ui.incorporacion.hidden = true;
    ui.pantallaApp.hidden = false;
    ui.barraNav.hidden = false;
    metricas = crearMetricas('');
    abrirApp('inicio');
    // Primer contacto hablado, sin tutorial, en una burbuja de chat que apunta al ícono de Paso a Paso.
    // Se habla dentro de este toque (política de autoplay de Chrome Android).
    mostrarTarjeta({ texto: MENSAJES.bienvenidaGlobo, ancla: '#app-pasoapaso', modo: 'pie' });
    $('#app-pasoapaso').focus();
    hablar(MENSAJES.bienvenida);
  }

  /* ================= PWA: funciona sin internet ================= */

  function registrarServiceWorker() {
    const esWeb = window.location.protocol === 'https:' || window.location.protocol === 'http:';
    if (!esWeb || !('serviceWorker' in navigator)) return; // con doble clic (file://) no aplica
    navigator.serviceWorker.register('service-worker.js').catch(() => { /* sigue funcionando sin caché */ });
  }

  /* ================= Conexión de eventos ================= */

  /** Los botones de la burbuja se vuelven a crear en cada paso: se escuchan desde el contenedor. */
  function alClicEnBurbuja(evento) {
    const boton = evento.target.closest('[data-accion-globo]');
    if (!boton) return;
    const acciones = { repetir, 'no-entiendo': noEntiendo, ocultar: ocultarAsistente, 'cerrar-escudo': cerrarEscudo };
    acciones[boton.dataset.accionGlobo]();
  }

  function conectarEventos() {
    $('#inc-enlace').addEventListener('click', abrirEnlaceDelFamiliar);
    $('#inc-empezar').addEventListener('click', terminarIncorporacion);
    ui.btnAyuda.addEventListener('click', alTocarPedirAyuda);
    ui.btnAyuda.addEventListener('pointerdown', alEmpezarArrastre);
    ui.btnAyuda.addEventListener('pointermove', alArrastrar);
    ui.btnAyuda.addEventListener('pointerup', alSoltarArrastre);
    ui.btnAyuda.addEventListener('pointercancel', () => { arrastre = null; ui.btnAyuda.classList.remove('arrastrando'); });
    document.querySelectorAll('.btn-lado').forEach((b) => b.addEventListener('click', () => cambiarLadoBoton(b.dataset.lado)));
    document.querySelectorAll('[data-simular]').forEach((b) => b.addEventListener('click', () => simularError(b.dataset.simular)));
    window.addEventListener('online', alVolverLaSenal);
    window.addEventListener('offline', alPerderLaSenal);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', ajustarAlTeclado);
    ui.tarjeta.addEventListener('click', alClicEnBurbuja);
    $('#btn-inicio').addEventListener('click', volverAlInicio);
    $('#btn-ajustes').addEventListener('click', () => abrirModal(ui.ajustes, '#btn-ajustes-cerrar'));
    $('#btn-ajustes-cerrar').addEventListener('click', () => cerrarModal(ui.ajustes));
    $('#btn-metricas').addEventListener('click', abrirMetricas);
    $('#btn-metricas-cerrar').addEventListener('click', () => cerrarModal(ui.metricas));
    $('#btn-reiniciar').addEventListener('click', reiniciarDemo);
    $('#btn-voz').addEventListener('click', (e) => alternarOpcion(e.currentTarget, 'vozActiva', 'Voz'));
    $('#btn-vibracion').addEventListener('click', (e) => alternarOpcion(e.currentTarget, 'vibracionActiva', 'Vibración'));
    document.querySelectorAll('.btn-texto').forEach((b) => b.addEventListener('click', () => {
      cambiarTamanoTexto(b);
      colocarBurbuja();
    }));
    ui.pagina.addEventListener('click', alClicEnPagina, true); // fase de captura: antes que la app
    document.addEventListener('keydown', alPresionarTecla);
    window.addEventListener('resize', () => {
      ajustarAlTeclado();
      aplicarPosicionBoton(); // también al girar el teléfono
      evitarQueElBotonTape();
      reubicarResaltado();
    });
  }

  conectarEventos();
  registrarServiceWorker();
  window.requestAnimationFrame(seguirResaltado);
})();
