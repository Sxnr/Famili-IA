'use strict';
/*
 * app.js — El asistente "Paso a Paso" (app móvil PWA, con un teléfono simulado).
 *
 * PRINCIPIO CENTRAL: un toque en AYUDA = UNA captura = UNA ayuda. Nada es automático.
 * La persona mayor decide cuándo pedir ayuda: sin tocar AYUDA el asistente nunca
 * aparece ni habla (no avanza solo, no detecta estafas solo, no se reactiva solo).
 *
 * Flujo de cada toque:
 *  1. Si hace falta, pregunta "¿Qué necesitas?" (primera vez o sin objetivo).
 *  2. capturarPantalla(): captura interna (DOM → SVG → canvas → JPEG 720px, datos sensibles como ••••).
 *  3. La envía al servidor intermedio propio (config.js) con la lista de elementos tocables.
 *  4. Recibe JSON {paso, texto, elementoId, confianza, tipoMensaje}.
 *  5. BORRA la captura al instante. Nunca se guarda.
 *  6. Muestra UNA instrucción junto al elemento y la lee en voz alta.
 * Respaldo local: si la IA no responde en 6 s, no hay internet o no hay servidor,
 * el guion genérico + el mapeador de la tienda dan la instrucción del paso actual.
 * En la pasarela de pago / banco nunca se captura ni se llama a la IA.
 */
(function () {
  const { GUION, completarTexto } = window.PasoGuion;
  const { ocultarCamposSensibles, esDominioProtegido, obtenerDominio, esCampoDelDomSensible } = window.PasoPrivacidad;
  const Tiendas = window.PasoTiendas;
  const Captura = window.PasoCaptura;
  const IA = window.PasoIA;

  const UMBRAL_CONFIANZA = 0.7;
  const DEMORA_MICROFONO_MS = 1500;
  const DURACION_BURBUJA_BREVE_MS = 6000;
  const DURACION_MINIMA_MIRANDO_MS = 1000;
  const DESPLAZAMIENTO_MOVER_POR_MI = 160;
  const VIGENCIA_CAPTURA_COMPARTIDA_MS = 2 * 60 * 1000;
  const VIBRACION_ERROR = 80;
  const VIBRACION_ESCUDO = [150, 100, 150];
  const ESCALAS_TEXTO = { '1': '125%', '1.2': '150%', '1.4': '175%' }; // 20px, 24px, 28px
  const SELECTOR_ENFOCABLE = 'input:not([type="hidden"]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';
  // En el modo tienda real, tocar cualquier parte de la captura también cuenta como "tocar la tienda"
  const SELECTOR_INTERACTIVO = 'button, a, input, select, textarea, [data-accion], [data-abrir-app], [data-toque-real]';
  const COLA = 16;
  const MARGEN = 8;
  const PRODUCTO_POR_DEFECTO = 'lo que buscas';

  const MENSAJES = Object.freeze({
    bienvenida: 'Hola, soy Paso a Paso. Cuando no sepas qué hacer en una tienda, toca el botón azul que dice Pedir ayuda y yo te digo dónde tocar, de a un paso.',
    bienvenidaGlobo: 'Hola, soy Paso a Paso. Si no sabes qué hacer, toca Pedir ayuda.',
    queNecesitas: '¿Qué necesitas?',
    queComprar: '¿Qué quieres comprar?',
    siguiente: 'Si necesitas más ayuda, toca AYUDA.',
    oculto: 'Si me necesitas, toca AYUDA.',
    errorToque: 'Esa no era. Toca AYUDA y lo vemos de nuevo.',
    noSeguro: 'No estoy seguro. ¿Quieres llamar a un familiar?',
    llamando: 'Llamando a tu familiar... (llamada simulada)',
    pausa: 'Aquí no miro. Recuerda: nunca compartas tu clave con nadie.',
    exito: '¡Lo lograste! Hiciste la compra por tu cuenta.',
    seguro: 'Sí, puedes seguir. Esta página es de la tienda y no te pide nada raro.',
    escudo: 'Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.',
    bloqueo: 'Lo bloqueé. Ese mensaje es falso: quería que mandaras tu dinero fuera de la tienda. Así se hacen las estafas.',
    errorVista: 'No alcanzo a ver bien esa parte. Mueve la pantalla un poquito hacia arriba y la miramos de nuevo.',
    errorCaida: 'La página de la tienda se quedó pegada, pero quédate tranquila: tu dinero está a salvo. Toquemos la flechita redonda para recargar.',
    errorSenal: 'Se me fue la señal un segundo. No te preocupes, dame un momento y lo intentamos otra vez.',
    compartidaFinal: 'Ahora vuelve a tu tienda y toca donde te marqué.',
    compartidaSinIA: 'No pude mirar la captura ahora. Inténtalo de nuevo en un rato.'
  });

  const $ = (selector) => document.querySelector(selector);
  /** Partes de la burbuja: se buscan cada vez porque la burbuja se vuelve a dibujar en cada ayuda. */
  const parte = (id) => document.getElementById(id);

  const ui = {
    incorporacion: $('#incorporacion'), incChat: $('#inc-chat'), incListo: $('#inc-listo'),
    contenido: $('#contenido'), pantallaApp: $('#pantalla-app'), barraNav: $('#barra-navegacion'),
    pagina: $('#pagina'), url: $('#url'),
    btnAyuda: $('#btn-ayuda'), btnAyudaTexto: $('#btn-ayuda-texto'), mirando: $('#mirando'), franja: $('#franja'),
    metricasResumen: $('#metricas-resumen'), detalle: $('#detalle-tecnico'), btnDetalle: $('#btn-detalle'),
    tarjeta: $('#tarjeta'), plantillaGlobo: $('#plantilla-globo'), plantillaEscudo: $('#plantilla-escudo'),
    spotlight: $('#spotlight'), metricas: $('#metricas'), ajustes: $('#ajustes'),
    metricasLista: $('#metricas-lista'), vistaIa: $('#vista-ia'),
    compartido: $('#compartido'), compartidoImagen: $('#compartido-imagen'), compartidoMarca: $('#compartido-marca'),
    compartidoTexto: $('#compartido-texto'), compartidoOpciones: $('#compartido-opciones')
  };

  // Estado del asistente (un solo objeto, se cambia solo con las funciones de abajo)
  const estado = {
    tienda: null,
    modo: 'inactivo',          // 'inactivo' | 'preguntando' | 'mostrando'
    objetivo: null,            // lo que la persona quiere comprar (se recuerda entre toques)
    peticion: 'comprar',       // 'comprar' | 'no_se' | 'seguridad'
    instruccion: null,         // { elemento, permitido, paso } mientras una instrucción está a la vista
    escudoActivo: false, errorActivo: null, mirando: false, respuestaPersona: '',
    vozActiva: true, vibracionActiva: true, ultimoHablado: [], ultimaExplicacion: '',
    temporizadorMicrofono: null, ultimaFuente: '', ultimosElementos: [],
    ladoBoton: 'derecha', altoBoton: null
  };
  let metricas = crearMetricas();
  let capturas = { tomadas: 0, borradas: 0 };
  const capturasGuardadas = Object.freeze([]); // siempre vacío: nada se guarda

  /* ================= Métricas ================= */

  function crearMetricas() {
    return {
      tienda: '', pedidosAyuda: 0, comprasTerminadas: 0, alertasEstafa: 0,
      erroresPorPaso: {}, repetir: 0, noEntiendo: 0, llamadasFamiliar: 0, camposOcultos: 0,
      respuestasIA: 0, respuestasRespaldo: 0
    };
  }

  function sumarMetrica(campo) {
    metricas = { ...metricas, [campo]: metricas[campo] + 1 };
  }

  function sumarError(pasoId) {
    const anteriores = metricas.erroresPorPaso[pasoId] || 0;
    metricas = { ...metricas, erroresPorPaso: { ...metricas.erroresPorPaso, [pasoId]: anteriores + 1 } };
  }

  /* ================= Voz y vibración ================= */

  /**
   * Dice una o varias frases. Las frases fijas suenan con la voz Daniela (audio/<id>.ogg);
   * las dinámicas, con la voz del sistema (ver voz.js). Siempre dentro de un toque de la persona.
   */
  function hablar(partes) {
    estado.ultimoHablado = [].concat(partes);
    if (!estado.vozActiva) return;
    window.PasoVoz.decir(estado.ultimoHablado);
  }

  function callar() {
    window.PasoVoz.detener();
  }

  /** Vibración suave. Si el equipo no vibra (o está desactivada), no pasa nada. */
  function vibrar(patron) {
    if (!estado.vibracionActiva || typeof navigator.vibrate !== 'function') return;
    try { navigator.vibrate(patron); } catch (error) { /* sin vibración */ }
  }

  /* ================= Lectura de la pantalla ================= */

  function nombreDeCampo(campo) {
    const etiqueta = campo.id && ui.pagina.querySelector(`label[for="${campo.id}"]`);
    return etiqueta ? etiqueta.textContent.trim() : (campo.getAttribute('aria-label') || '');
  }

  function esSensible(campo) {
    return esCampoDelDomSensible(campo, nombreDeCampo(campo));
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

  /** Estructura de la pantalla, ya sin datos sensibles (la usa el respaldo local). */
  function leerEstructuraSegura() {
    const url = estado.tienda.url();
    const elementos = Array.from(ui.pagina.querySelectorAll('h1, h2, button, input, [role="dialog"]')).map(describirElemento);
    const estructura = ocultarCamposSensibles({ url, dominio: obtenerDominio(url), elementos });
    metricas = { ...metricas, camposOcultos: Math.max(metricas.camposOcultos, estructura.camposOcultos) };
    return estructura;
  }

  /** Modo escudo: busca ventanas que piden transferir fuera de la tienda. */
  function detectarEstafa(estructura) {
    const sospechoso = estructura.elementos.find((e) =>
      e.tipo === 'dialogo' && /transfer/i.test(e.texto) && /(cuenta|descuento|oferta)/i.test(e.texto));
    return sospechoso ? sospechoso.selector : null;
  }

  /* ================= Respaldo local: guion genérico + mapeador ================= */

  /** El paso del guion en que está la pantalla actual (URL simulada + elementos visibles). */
  function pasoSegunPantalla(app) {
    const indice = (id) => GUION.findIndex((p) => p.id === id);
    if (!app.esTienda) return indice('abrirTienda');
    const e = app.estado();
    const buscador = ui.pagina.querySelector('#tf-buscar');
    const conResultados = Boolean(ui.pagina.querySelector('#tf-resultados'));
    const mapa = {
      inicio: buscador && buscador.value.trim() ? indice('escribir') : indice('buscar'),
      resultados: conResultados ? indice('elegirProducto') : indice('buscar'),
      ficha: e.talla ? indice('agregar') : indice('elegirTalla'),
      carrito: e.carrito.length ? indice('pagar') : indice('buscar'),
      pago: e.pagado ? indice('confirmar') : indice('pagarBanco')
    };
    if (e.pantalla === 'ficha' && e.carrito.length && e.mensaje) return indice('irCarrito');
    return mapa[e.pantalla] !== undefined ? mapa[e.pantalla] : indice('buscar');
  }

  /**
   * interpretarPantalla(estructuraPagina, pasoGenerico) — el respaldo local de la IA.
   * Usa el mapeador de la tienda para ubicar el elemento del paso. La IA real
   * (servidor intermedio) devuelve el mismo formato a partir de la captura.
   * La IA nunca inventa el camino: solo UBICA el paso que dice el guion.
   */
  function interpretarPantalla(estructuraPagina, pasoGenerico) {
    const mapeador = Tiendas.MAPEADORES[estructuraPagina.dominio];
    const ubicacion = mapeador ? mapeador(pasoGenerico.id) : null;
    const elemento = ubicacion ? ui.pagina.querySelector(ubicacion.selector) : null;
    return {
      paso: pasoGenerico.id,
      texto: completarTexto(ubicacion ? ubicacion.texto : pasoGenerico.texto, estado.objetivo || PRODUCTO_POR_DEFECTO),
      elemento,
      permitido: ubicacion && ubicacion.permitir ? ui.pagina.querySelector(ubicacion.permitir) : null,
      confianza: elemento ? 0.95 : 0.3,
      tipoMensaje: 'instruccion'
    };
  }

  /** Lo que respondería la IA, calculado en el teléfono (sin red). */
  function respuestaLocal(peticion) {
    const app = estado.tienda;
    const estructura = leerEstructuraSegura();
    const estafa = detectarEstafa(estructura);
    if (estafa) return { tipoMensaje: 'alerta_estafa', texto: MENSAJES.escudo, elemento: ui.pagina.querySelector(estafa), confianza: 0.95 };
    if (peticion === 'seguridad') return { tipoMensaje: 'respuesta_seguridad', texto: MENSAJES.seguro, elemento: null, confianza: 0.9 };
    if (app.esTienda && app.estado().caida) {
      return { tipoMensaje: 'instruccion', paso: 'recargar', texto: MENSAJES.errorCaida, elemento: ui.pagina.querySelector('#tf-recargar'), confianza: 0.95 };
    }
    if (app.esTienda && app.estado().pantalla === 'exito') {
      return { tipoMensaje: 'instruccion', paso: 'exito', texto: MENSAJES.exito, elemento: ui.pagina.querySelector('h1'), confianza: 1, final: true };
    }
    return interpretarPantalla(estructura, GUION[pasoSegunPantalla(app)]);
  }

  /** Convierte la respuesta de la IA a la forma interna (elemento real de la pantalla). */
  function respuestaDeIA(datos, mapa) {
    const elemento = datos.elementoId ? mapa.get(datos.elementoId) : null;
    const pasoGenerico = GUION.find((p) => p.id === datos.paso);
    let permitido = null;
    if (pasoGenerico) {
      const mapeador = Tiendas.MAPEADORES[obtenerDominio(estado.tienda.url())];
      const ubicacion = mapeador ? mapeador(pasoGenerico.id) : null;
      permitido = ubicacion && ubicacion.permitir ? ui.pagina.querySelector(ubicacion.permitir) : null;
    }
    const confianza = datos.tipoMensaje === 'instruccion' && !elemento ? Math.min(datos.confianza, 0.3) : datos.confianza;
    return { ...datos, elemento, permitido, confianza };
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
    return ancla.isConnected ? ancla : null;
  }

  /** Rectángulos de todo lo visible en la app (botones, campos, imágenes y cada línea de texto). */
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

  /** Zona reservada fija sobre AYUDA: la app se achica para que la burbuja nunca tape contenido. */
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
    // Si el título de la página está antes del objetivo y caben los dos, se deja ver también el título
    const titulo = ui.pagina.querySelector('h1');
    const t = titulo && titulo !== elemento ? titulo.getBoundingClientRect() : null;
    const conTitulo = t && t.top < r.top && r.bottom - t.top <= zona.height - MARGEN * 2;
    const referencia = conTitulo ? t : r;
    if (alinearArriba || referencia.top < zona.top) ui.pagina.scrollTop += referencia.top - (zona.top + MARGEN);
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
   *  3. Si ambas chocan: zona reservada fija sobre AYUDA (la app se achica para que
   *     esa zona nunca tape contenido), con la colita hacia el objetivo.
   */
  /**
   * Tienda real: la burbuja flota ENCIMA de la captura, junto a la zona (abajo o arriba),
   * sin taparla y sin mover ni escalar la imagen (no se usa la zona reservada).
   */
  function colocarBurbujaSobreCaptura(conversacion, elemento) {
    const c = ui.contenido.getBoundingClientRect();
    const ancho = conversacion.offsetWidth;
    const alto = conversacion.offsetHeight;
    const boton = ui.btnAyuda.getBoundingClientRect();
    const r = elemento && elemento.isConnected && !elemento.hidden ? elemento.getBoundingClientRect() : boton;
    const centroX = r.left + r.width / 2;
    const left = Math.min(Math.max(centroX - ancho / 2, c.left + MARGEN), c.right - ancho - MARGEN);
    const colaX = Math.min(Math.max(centroX - left, 28), ancho - 28);
    const cabeAbajo = r.bottom + COLA + alto <= c.bottom - MARGEN && r !== boton;
    const top = cabeAbajo ? r.bottom + COLA : Math.max(c.top + MARGEN, r.top - COLA - alto);
    fijarPosicion(conversacion, top, left, colaX, cabeAbajo ? 'abajo' : 'arriba');
  }

  function colocarBurbuja() {
    const conversacion = ui.tarjeta;
    if (conversacion.hidden) return desactivarReserva();
    if (estado.tienda && estado.tienda.esCapturaReal) {
      desactivarReserva();
      return colocarBurbujaSobreCaptura(conversacion, resolverAncla(anclaActual.ancla));
    }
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
    const yaReservada = conversacion.reservaPara === elemento && Boolean(elemento);
    conversacion.reservaPara = null;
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
    conversacion.reservaPara = elemento;
    if (enPagina && modo === 'pie') ui.pagina.scrollTop = 0; // p. ej. compra exitosa: pedido y pie a la vista
    else if (enPagina) mostrarObjetivo(elemento, true); // objetivo (y título, si cabe) arriba de la zona
    const zona = ui.pagina.getBoundingClientRect();
    const top = zona.bottom + COLA;
    const r = elemento ? elemento.getBoundingClientRect() : ui.btnAyuda.getBoundingClientRect();
    const objetivoAbajo = !elemento || r.top >= zona.bottom; // p. ej. el propio botón AYUDA
    const { left, colaX } = horizontal(r.left + r.width / 2);
    fijarPosicion(conversacion, objetivoAbajo ? top - COLA : top, left, colaX, objetivoAbajo ? 'arriba' : 'abajo');
  }

  /* ================= Resaltado suave ================= */

  function selectorDe(elemento) {
    return elemento && elemento.id ? `#${elemento.id}` : '';
  }

  function resaltar(elemento, opciones) {
    const { variante = 'guia', enfocar = true } = opciones || {};
    if (!elemento || !ui.pagina.contains(elemento)) return ocultarResaltado();
    objetivoResaltado = elemento;
    ui.spotlight.hidden = false;
    ui.spotlight.dataset.objetivo = selectorDe(elemento);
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
    if (!objetivoResaltado.isConnected) return ocultarResaltado();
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

  /* ================= Botón AYUDA ================= */

  /**
   * AYUDA aparece SOLO dentro de la tienda (EN PAUSA en la pasarela de pago).
   * En la pantalla de inicio Paso a Paso es un ícono de app. Vive en su propia
   * franja inferior, así que nunca tapa botones ni texto.
   */
  function actualizarBoton() {
    const app = estado.tienda;
    const enTienda = Boolean(app && app.esTienda && !ui.pantallaApp.hidden);
    const enPausa = Boolean(enTienda && esDominioProtegido(app.url()));
    // En la tienda real el botón flota sobre la captura: no se reserva franja (la imagen no se mueve)
    ui.contenido.classList.toggle('con-franja-ayuda', enTienda && !app.esCapturaReal);
    // Tienda real: mientras la burbuja muestra una instrucción, ella ES el asistente (el botón no queda debajo)
    const burbujaEnCaptura = Boolean(app && app.esCapturaReal && estado.modo === 'mostrando');
    ui.btnAyuda.hidden = !enTienda || estado.escudoActivo || burbujaEnCaptura;
    ui.btnAyuda.classList.toggle('btn-ayuda-pausa', enPausa);
    ui.btnAyudaTexto.textContent = enPausa ? 'EN PAUSA' : 'AYUDA';
    ui.btnAyuda.setAttribute('aria-label', enPausa ? 'Paso a Paso en pausa' : 'AYUDA');
    ui.contenido.classList.toggle('mostrando', estado.modo === 'mostrando');
    if (enTienda) evitarQueElBotonTape();
  }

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

  /** Alternativa sin arrastre (WCAG 2.5.7): si el botón tapa algo, se aparta solo al otro lado o a su franja. */
  function evitarQueElBotonTape() {
    if (ui.btnAyuda.hidden || !botonTapaAlgo()) return;
    estado.ladoBoton = estado.ladoBoton === 'derecha' ? 'izquierda' : 'derecha';
    aplicarPosicionBoton();
    if (!botonTapaAlgo()) return;
    estado.altoBoton = null;
    aplicarPosicionBoton();
    // Tienda real: si la zona ocupa todo el ancho, el botón sube justo encima de ella
    const zona = ui.pagina.querySelector('#real-zona:not([hidden])');
    if (zona && botonTapaAlgo()) {
      const c = ui.contenido.getBoundingClientRect();
      const z = zona.getBoundingClientRect();
      const alto = ui.btnAyuda.offsetHeight;
      const arriba = z.top - c.top - alto - 12;
      estado.altoBoton = Math.round(arriba > 0 ? arriba : z.bottom - c.top + 12);
      aplicarPosicionBoton();
    }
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

  /* Arrastre OPCIONAL con efecto imán: al soltarlo se pega al borde más cercano. */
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
    estado.altoBoton = Math.round(Math.min(Math.max(b.top - c.top, zona.top - c.top), c.height - b.height - 8));
    aplicarPosicionBoton();
    evitarQueElBotonTape();
    colocarBurbuja();
  }

  /** Dónde "vive" el asistente en la pantalla actual: el botón AYUDA o el ícono del inicio. */
  function anclaDelAsistente() {
    return estado.tienda && estado.tienda.esInicio ? '#app-pasoapaso' : ui.btnAyuda;
  }

  /** Indicador "Mirando…" junto al botón mientras se toma y analiza la captura. */
  function mostrarMirando(visible) {
    estado.mirando = visible;
    ui.mirando.hidden = !visible;
    if (!visible) return;
    const elemento = resolverAncla(anclaDelAsistente()) || ui.btnAyuda;
    const r = elemento.getBoundingClientRect();
    const c = ui.contenido.getBoundingClientRect();
    const ancho = ui.mirando.offsetWidth;
    ui.mirando.style.top = `${Math.max(4, r.top - c.top - ui.mirando.offsetHeight - 6)}px`;
    ui.mirando.style.left = `${Math.min(Math.max(4, r.left - c.left + r.width / 2 - ancho / 2), c.width - ancho - 4)}px`;
  }

  /* ================= La burbuja del asistente (una sola a la vez) ================= */

  /** Elimina del DOM la burbuja anterior (y sus botones) y dibuja una nueva desde la plantilla. */
  function dibujarDesdePlantilla(plantilla) {
    window.clearTimeout(temporizadorBreve);
    // El escudo es un alertdialog: no debe quedar dentro de una región "status"
    if (plantilla === ui.plantillaEscudo) {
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

  function crearBotonOpcion({ etiqueta, alTocar, nombreAccesible }) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'btn-opcion';
    boton.textContent = etiqueta;
    if (nombreAccesible) boton.setAttribute('aria-label', nombreAccesible);
    boton.addEventListener('click', alTocar);
    return boton;
  }

  function mostrarTexto(id, texto) {
    const nodo = parte(id);
    nodo.hidden = !texto;
    nodo.textContent = texto;
  }

  /**
   * Muestra la burbuja del asistente junto a su ancla (elemento o selector).
   * alerta: naranjo con ⚠ y "Cuidado". persona: respuesta de la persona (globo claro).
   * breve: se cierra sola después de unos segundos.
   */
  function mostrarTarjeta({
    texto, aviso = '', pasoIndice = -1, conAcciones = true, opciones = [], alerta = false,
    ancla = null, modo = 'junto', persona = '', privacidad = '', breve = false, conCambiar = false
  }) {
    dibujarDesdePlantilla(ui.plantillaGlobo);
    parte('globo').classList.toggle('globo-alerta', alerta);
    parte('globo-alerta-titulo').hidden = !alerta;
    mostrarTexto('tarjeta-aviso', aviso);
    parte('tarjeta-texto').textContent = texto;
    const conProgreso = pasoIndice >= 0;
    parte('progreso-fila').hidden = !conProgreso;
    parte('tarjeta-progreso').textContent = conProgreso ? `Paso ${pasoIndice + 1} de ${GUION.length}` : '';
    if (conProgreso) dibujarPuntos(pasoIndice, GUION.length);
    mostrarTexto('tarjeta-privacidad', privacidad);
    mostrarTexto('globo-persona', persona);
    parte('tarjeta-acciones').hidden = !conAcciones;
    parte('btn-cambiar').hidden = !conCambiar;
    parte('tarjeta-opciones').replaceChildren(...opciones.map(crearBotonOpcion));
    actualizarBoton();
    anclaActual = { ancla, modo };
    colocarBurbuja();
    if (breve) temporizadorBreve = window.setTimeout(ocultarTarjeta, DURACION_BURBUJA_BREVE_MS);
  }

  function ocultarTarjeta() {
    window.clearTimeout(temporizadorBreve);
    ui.tarjeta.hidden = true;
    ui.tarjeta.replaceChildren();
    desactivarReserva();
  }

  /** Burbuja corta que dice cómo volver a pedir ayuda (se cierra sola). */
  function mostrarBreve(texto, aviso) {
    estado.modo = 'inactivo';
    mostrarTarjeta({ texto, aviso, conAcciones: false, ancla: anclaDelAsistente(), breve: true });
  }

  /** Cambia una parte de la burbuja (aviso, explicación...) y la vuelve a ubicar. */
  function actualizarParte(id, texto) {
    if (!parte(id)) return;
    mostrarTexto(id, texto);
    colocarBurbuja();
  }

  /** Franja superior: dice si la última ayuda vino de la IA real o del respaldo local. */
  function actualizarFranja() {
    const hayFuncion = Boolean(window.PASO_CONFIG && window.PASO_CONFIG.urlIA) && window.location.protocol === 'https:';
    const conIA = estado.ultimaFuente ? estado.ultimaFuente === 'IA real' : hayFuncion;
    ui.franja.textContent = `Prototipo · datos ficticios · ${conIA ? 'IA real' : 'IA de respaldo'}`;
  }

  /* ================= Un toque en AYUDA ================= */

  function alTocarAyuda() {
    if (ignorarProximoClic) { ignorarProximoClic = false; return; } // venía de un arrastre
    const app = estado.tienda;
    if (!app || !(app.esTienda || app.esInicio) || estado.mirando) return;
    if (estado.escudoActivo) return parte('btn-escudo-cerrar').focus();
    sumarMetrica('pedidosAyuda');
    estado.instruccion = null;
    ocultarResaltado();
    // En la pasarela de pago / banco: NUNCA se captura ni se llama a la IA
    if (esDominioProtegido(app.url())) return app.esCapturaReal ? mostrarPausaCapturaReal() : mostrarPausa();
    if (!estado.objetivo) return preguntarQueNecesita();
    pedirAyuda('comprar');
  }

  function preguntarQueNecesita() {
    estado.modo = 'preguntando';
    mostrarTarjeta({
      texto: MENSAJES.queNecesitas, conAcciones: false, ancla: anclaDelAsistente(),
      opciones: [
        { etiqueta: 'Quiero comprar algo', alTocar: preguntarQueComprar },
        { etiqueta: 'No sé qué hacer aquí', alTocar: () => pedirAyuda('no_se', 'No sé qué hacer aquí') },
        { etiqueta: '¿Esto es seguro?', alTocar: () => pedirAyuda('seguridad', '¿Esto es seguro?') }
      ]
    });
    hablar(MENSAJES.queNecesitas);
    parte('tarjeta-opciones').querySelector('button').focus();
  }

  function preguntarQueComprar() {
    estado.modo = 'preguntando';
    mostrarTarjeta({
      texto: MENSAJES.queComprar, conAcciones: false, ancla: anclaDelAsistente(),
      opciones: [
        { etiqueta: 'Zapatillas', alTocar: () => elegirObjetivo('zapatillas', 'Zapatillas') },
        { etiqueta: '🎤 Decirlo con mi voz', nombreAccesible: 'Decir con mi voz lo que quiero comprar', alTocar: escucharMicrofono }
      ]
    });
    hablar(MENSAJES.queComprar);
    parte('tarjeta-opciones').querySelector('button').focus();
  }

  function elegirObjetivo(objetivo, respuesta) {
    estado.objetivo = objetivo;
    pedirAyuda('comprar', respuesta);
  }

  /** Micrófono simulado: solo escucha al apretar su botón y lo muestra. */
  function escucharMicrofono(evento) {
    evento.currentTarget.disabled = true;
    parte('escuchando').hidden = false;
    colocarBurbuja();
    callar();
    estado.temporizadorMicrofono = window.setTimeout(() => {
      estado.temporizadorMicrofono = null;
      if (estado.modo === 'preguntando') elegirObjetivo('zapatillas', '🎤 zapatillas');
    }, DEMORA_MICROFONO_MS);
  }

  function esperar(ms) {
    return new Promise((resolver) => window.setTimeout(resolver, ms));
  }

  /**
   * capturarPantalla(): UNA captura interna de lo visible, con los datos sensibles
   * tapados. Se cuenta como tomada; quien la usa debe llamar a borrarCaptura().
   */
  async function capturarPantalla() {
    try {
      const captura = await Captura.capturar(ui.pagina, esSensible);
      capturas = { ...capturas, tomadas: capturas.tomadas + 1 };
      return captura;
    } catch (error) {
      return null; // si no se pudo dibujar, la ayuda sigue con el respaldo local
    }
  }

  /** Borra la captura al instante: vacía el canvas, suelta las variables. Nunca se guarda. */
  function borrarCaptura(captura) {
    if (!captura) return;
    captura.borrar();
    capturas = { ...capturas, borradas: capturas.borradas + 1 };
  }

  /**
   * Una ayuda completa: captura → IA (o respaldo local) → borrar → UNA instrucción.
   * peticion: 'comprar' | 'no_se' | 'seguridad'. respuestaPersona: su globo de chat.
   */
  async function pedirAyuda(peticion, respuestaPersona) {
    const app = estado.tienda;
    if (esDominioProtegido(app.url())) return mostrarPausa(); // nunca en la pasarela
    if (app.esCapturaReal) return pedirAyudaCapturaReal(peticion, respuestaPersona);
    estado.peticion = peticion;
    estado.respuestaPersona = respuestaPersona || '';
    estado.modo = 'inactivo';
    ocultarTarjeta();
    mostrarMirando(true);
    const inicio = Date.now();
    const urlInicial = app.url();
    const dibujoInicial = ui.pagina.firstElementChild; // cambia si la tienda vuelve a dibujarse
    let captura = null;
    try {
      const { lista, mapa } = Captura.listarElementosTocables(ui.pagina, esSensible);
      estado.ultimosElementos = lista;
      captura = await capturarPantalla();
      let datosIA = null;
      if (captura) {
        const consulta = {
          imagen: captura.base64, elementos: lista, peticion,
          objetivo: estado.objetivo || '', pantalla: obtenerDominio(urlInicial)
        };
        datosIA = await IA.pedirInstruccion(consulta);
        consulta.imagen = null;
      }
      borrarCaptura(captura);
      captura = null;
      await esperar(Math.max(0, DURACION_MINIMA_MIRANDO_MS - (Date.now() - inicio)));
      mostrarMirando(false);
      if (estado.tienda !== app || esDominioProtegido(app.url())) return; // cambió de app o entró a la pasarela
      // Si la pantalla cambió mientras miraba, la respuesta de la IA ya no sirve: se usa la pantalla actual
      const mismaPantalla = app.url() === urlInicial && ui.pagina.firstElementChild === dibujoInicial;
      if (datosIA && !mismaPantalla) datosIA = null;
      let respuesta = datosIA ? respuestaDeIA(datosIA, mapa) : respuestaLocal(peticion);
      // Defensa extra: si en el teléfono se detecta una estafa, eso manda sobre cualquier respuesta de la IA
      if (datosIA && respuesta.tipoMensaje !== 'alerta_estafa') {
        const local = respuestaLocal(peticion);
        if (local.tipoMensaje === 'alerta_estafa') respuesta = local;
      }
      estado.ultimaFuente = datosIA ? 'IA real' : 'respaldo';
      actualizarFranja();
      sumarMetrica(datosIA ? 'respuestasIA' : 'respuestasRespaldo');
      mostrarRespuesta(respuesta);
    } catch (error) {
      // Algo inesperado: AYUDA nunca queda bloqueado y la persona recibe un mensaje calmado
      borrarCaptura(captura);
      sinSenal();
    } finally {
      if (estado.mirando) mostrarMirando(false);
    }
  }

  /* ---------- Modo "Tienda real (prueba)" ---------- */

  let guionCapturasReales = null;

  // Paso del guion genérico que corresponde a cada captura real (para los puntos de progreso)
  const PASO_DE_CAPTURA = Object.freeze({
    '01-inicio.jpg': 'buscar', '02-resultados.jpg': 'elegirProducto', '03-producto.jpg': 'elegirTalla',
    '04-talla.jpg': 'agregar', '05-carrito.jpg': 'pagar', '06-pago.jpg': 'pagarBanco'
  });

  /**
   * Respaldo sin IA: capturas-reales/guion.json. Cada paso trae la captura, la caja y el texto;
   * "boton_mover_por_mi" agrega el botón "Mover por mí"; "pausa_pago"/"no_enviar_a_ia" marcan el pago.
   */
  async function cargarGuionCapturasReales() {
    if (guionCapturasReales) return guionCapturasReales;
    try {
      const respuesta = await fetch('capturas-reales/guion.json', { cache: 'no-store' });
      const datos = await respuesta.json();
      guionCapturasReales = (datos.pasos || datos.capturas || []).map((p) => ({
        ...p, captura: p.captura || p.archivo, paso: p.paso || PASO_DE_CAPTURA[p.captura || p.archivo] || 'otro'
      }));
    } catch (error) {
      guionCapturasReales = []; // con doble clic (file://) el navegador no deja leerlo
    }
    return guionCapturasReales;
  }

  function agregarMoverPorMiReal(app) {
    const opciones = parte('tarjeta-opciones');
    if (!opciones) return;
    opciones.replaceChildren(crearBotonOpcion({
      etiqueta: 'Mover por mí',
      alTocar: () => {
        estado.instruccion = null;
        ocultarResaltado();
        app.avanzar(); // simula bajar la pantalla: siguiente captura
        mostrarBreve(MENSAJES.siguiente);
      }
    }));
    colocarBurbuja();
  }

  /** Pago de la tienda real: no se envía nada; se muestra el aviso de cuidado del guion. */
  async function mostrarPausaCapturaReal() {
    const app = estado.tienda;
    const entrada = (await cargarGuionCapturasReales()).find((p) => p.captura === app.archivoActual());
    if (!entrada || !entrada.texto) return mostrarPausa();
    const zona = entrada.caja ? app.mostrarZona(entrada.caja) : null;
    estado.modo = zona ? 'mostrando' : 'inactivo'; // el botón se aparta mientras se ve el aviso
    mostrarTarjeta({ texto: entrada.texto, alerta: true, conAcciones: Boolean(zona), ancla: zona || ui.btnAyuda });
    if (zona) resaltar(zona, { variante: 'alerta', enfocar: false });
    hablar(entrada.texto);
  }

  /**
   * Un toque de AYUDA sobre una captura real: se envía ESA imagen (sin lista de elementos)
   * con lo que pidió la persona; la IA devuelve una caja de dónde tocar. La imagen enviada
   * se descarta tras la respuesta (la de la galería sigue: es material de demo).
   */
  async function pedirAyudaCapturaReal(peticion, respuestaPersona) {
    const app = estado.tienda;
    estado.peticion = peticion;
    estado.respuestaPersona = respuestaPersona || '';
    estado.modo = 'inactivo';
    ocultarTarjeta();
    mostrarMirando(true);
    const inicio = Date.now();
    const archivo = app.archivoActual();
    try {
      let imagen = null;
      try { imagen = await app.capturaEnBase64(); } catch (error) { imagen = null; }
      let datos = null;
      if (imagen && esDominioProtegido(app.url())) imagen = null; // doble seguro: nunca la pasarela
      if (imagen) {
        capturas = { ...capturas, tomadas: capturas.tomadas + 1 };
        datos = await IA.pedirInstruccion({ imagen, elementos: [], peticion, objetivo: estado.objetivo || '', modo: 'captura-real' });
        imagen = null; // descartada: no queda copia
        capturas = { ...capturas, borradas: capturas.borradas + 1 };
      }
      if (datos && datos.tipoMensaje === 'instruccion' && !datos.caja) datos = null; // sin caja no sirve
      const guion = await cargarGuionCapturasReales();
      await esperar(Math.max(0, DURACION_MINIMA_MIRANDO_MS - (Date.now() - inicio)));
      mostrarMirando(false);
      if (estado.tienda !== app || app.archivoActual() !== archivo) return; // cambió la captura mientras miraba
      const entrada = guion.find((c) => c.captura === archivo);
      if (entrada && entrada.no_enviar_a_ia) datos = null; // por si acaso: esta captura nunca usa la IA
      if (datos && datos.caja) datos = { ...datos, caja: app.cajaDesdeCaptura(datos.caja) }; // la IA vio solo lo visible
      const respuesta = datos || (entrada && entrada.caja
        ? { tipoMensaje: 'instruccion', paso: entrada.paso, texto: entrada.texto, caja: entrada.caja, confianza: 0.95 }
        : { tipoMensaje: 'instruccion', paso: 'otro', texto: 'Para probar la tienda real, abre la demo desde la web.', caja: null, confianza: 0 });
      estado.ultimaFuente = datos ? 'IA real' : 'respaldo';
      actualizarFranja();
      sumarMetrica(datos ? 'respuestasIA' : 'respuestasRespaldo');
      if (respuesta.tipoMensaje !== 'instruccion') return mostrarRespuesta({ ...respuesta, elemento: null });
      if (respuesta.confianza < UMBRAL_CONFIANZA || !respuesta.caja) return ofrecerFamiliar(estado.respuestaPersona);
      const zona = app.mostrarZona(respuesta.caja); // la zona resaltada se vuelve tocable
      evitarQueElBotonTape();
      mostrarInstruccion({ ...respuesta, elemento: zona, permitido: null }, estado.respuestaPersona);
      estado.respuestaPersona = '';
      // "boton_mover_por_mi": la persona no tiene que deslizar; un toque baja la pantalla por ella
      if (!datos && entrada && entrada.boton_mover_por_mi) agregarMoverPorMiReal(app);
    } catch (error) {
      sinSenal();
    } finally {
      if (estado.mirando) mostrarMirando(false);
    }
  }

  /** Muestra UNA respuesta según su tipo. */
  function mostrarRespuesta(respuesta) {
    const persona = estado.respuestaPersona;
    estado.respuestaPersona = '';
    if (respuesta.tipoMensaje === 'alerta_estafa') return activarEscudo(respuesta.elemento || ui.pagina.querySelector('[data-falso]'));
    if (respuesta.tipoMensaje === 'no_veo_bien') return errorNoSeVe();
    if (respuesta.tipoMensaje === 'respuesta_seguridad') {
      estado.modo = 'inactivo';
      mostrarTarjeta({ texto: respuesta.texto, persona, ancla: anclaDelAsistente(), conCambiar: Boolean(estado.objetivo) });
      return hablar(respuesta.texto);
    }
    if (respuesta.confianza < UMBRAL_CONFIANZA) return ofrecerFamiliar(persona);
    mostrarInstruccion(respuesta, persona);
  }

  function mostrarInstruccion(respuesta, persona) {
    const pasoIndice = GUION.findIndex((p) => p.id === respuesta.paso);
    const generico = GUION[pasoIndice];
    const ocultos = leerEstructuraSegura().camposOcultos;
    estado.modo = respuesta.final ? 'inactivo' : 'mostrando';
    estado.instruccion = respuesta.final ? null
      : { elemento: respuesta.elemento, permitido: respuesta.permitido, paso: respuesta.paso, momento: Date.now() };
    estado.ultimaExplicacion = generico ? completarTexto(generico.explicacion, estado.objetivo || PRODUCTO_POR_DEFECTO) : '';
    mostrarTarjeta({
      texto: respuesta.texto, pasoIndice, persona, conCambiar: Boolean(estado.objetivo),
      conAcciones: !respuesta.final, // la burbuja final es corta: no tapa el pedido ni el pie
      ancla: respuesta.elemento, modo: respuesta.final ? 'pie' : 'junto',
      privacidad: ocultos ? `Oculté ${ocultos} datos privados antes de mirar esta pantalla.` : ''
    });
    if (!respuesta.final) resaltar(respuesta.elemento);
    hablar(respuesta.texto);
  }

  function ofrecerFamiliar(persona) {
    estado.modo = 'inactivo';
    mostrarTarjeta({
      texto: MENSAJES.noSeguro, persona, ancla: anclaDelAsistente(),
      opciones: [{ etiqueta: '📞 Llamar a un familiar', alTocar: llamarFamiliar }]
    });
    hablar(MENSAJES.noSeguro);
  }

  function llamarFamiliar() {
    sumarMetrica('llamadasFamiliar');
    actualizarParte('tarjeta-aviso', MENSAJES.llamando);
    hablar(MENSAJES.llamando);
  }

  /** "Cambiar lo que busco": olvida el objetivo y vuelve a preguntar. */
  function cambiarObjetivo() {
    estado.objetivo = null;
    estado.instruccion = null;
    ocultarResaltado();
    preguntarQueComprar();
  }

  /* ================= Después de una instrucción: la persona toca ================= */

  /**
   * Solo actúa si hay una instrucción a la vista. Toque correcto: pasa y la burbuja
   * se despide. Toque equivocado: se detiene, vibra suave y avisa con calma.
   * Sin instrucción, el asistente no hace nada (la persona compra sola).
   */
  function alClicEnPagina(evento) {
    const enFalso = evento.target.closest('[data-falso]');
    if (enFalso && estado.escudoActivo) return bloquearMensajeFalso(evento);
    const instruccion = estado.instruccion;
    if (!instruccion) return; // sin instrucción activa, el asistente nunca dice nada
    const vigencia = (window.PASO_CONFIG && window.PASO_CONFIG.vigenciaInstruccionMs) || 15000;
    if (Date.now() - instruccion.momento > vigencia) { // instrucción vieja: se retira en silencio
      estado.instruccion = null;
      const zonaVieja = ui.pagina.querySelector('#real-zona');
      if (zonaVieja && !zonaVieja.contains(evento.target)) zonaVieja.hidden = true;
      return ocultarResaltado();
    }
    // Solo cuenta un toque en un elemento interactivo de la tienda (no texto, no espacio vacío),
    // y nunca sobre el mensaje falso de oferta
    if (!evento.target.closest(SELECTOR_INTERACTIVO) || enFalso) return;
    const correcto = (instruccion.elemento && instruccion.elemento.contains(evento.target)) ||
      (instruccion.permitido && instruccion.permitido.contains(evento.target));
    estado.instruccion = null;
    ocultarResaltado();
    // En la tienda real, la zona deja de ser tocable apenas se usa la instrucción (para el siguiente paso: AYUDA)
    const zonaReal = !correcto && ui.pagina.querySelector('#real-zona');
    if (zonaReal) zonaReal.hidden = true;
    // Toque correcto: la app lo procesa primero (p. ej. abre la tienda) y después la burbuja se despide
    if (correcto) return window.setTimeout(() => mostrarBreve(MENSAJES.siguiente), 0);
    evento.preventDefault();
    evento.stopImmediatePropagation();
    sumarError(instruccion.paso || 'otro');
    vibrar(VIBRACION_ERROR);
    mostrarBreve(MENSAJES.errorToque);
    hablar(MENSAJES.errorToque);
  }

  function repetir() {
    sumarMetrica('repetir');
    if (estado.instruccion && estado.instruccion.elemento) resaltar(estado.instruccion.elemento, { enfocar: false });
    hablar(estado.ultimoHablado.length ? estado.ultimoHablado : parte('tarjeta-texto').textContent);
  }

  function noEntiendo() {
    sumarMetrica('noEntiendo');
    const explicacion = estado.ultimaExplicacion || 'Toca AYUDA y te digo qué hacer.';
    actualizarParte('tarjeta-explicacion', explicacion);
    hablar(explicacion);
  }

  function cerrarAsistente() {
    window.clearTimeout(estado.temporizadorMicrofono);
    estado.temporizadorMicrofono = null;
    estado.modo = 'inactivo';
    estado.instruccion = null;
    ocultarTarjeta();
    ocultarResaltado();
    callar();
    actualizarBoton();
  }

  /** "Ocultar": la ayuda se aparta, pero nunca desaparece sin decir cómo volver. */
  function ocultarAsistente() {
    window.clearTimeout(estado.temporizadorMicrofono);
    estado.instruccion = null;
    ocultarResaltado();
    callar();
    mostrarBreve(MENSAJES.oculto);
    hablar(MENSAJES.oculto);
  }

  /* ================= Pasarela de pago / banco: no se mira ================= */

  function mostrarPausa() {
    estado.modo = 'inactivo';
    // Alerta compacta: en la pasarela el asistente no mira ni desplaza la pantalla
    mostrarTarjeta({ texto: MENSAJES.pausa, alerta: true, conAcciones: false, ancla: ui.btnAyuda });
    hablar(['Cuidado.', MENSAJES.pausa]);
  }

  /* ================= Modo escudo (solo si la persona pidió ayuda) ================= */

  function activarEscudo(elemento) {
    estado.escudoActivo = true;
    estado.modo = 'inactivo';
    sumarMetrica('alertasEstafa');
    dibujarDesdePlantilla(ui.plantillaEscudo);
    actualizarBoton();
    anclaActual = { ancla: elemento, modo: 'junto' };
    colocarBurbuja();
    vibrar(VIBRACION_ESCUDO);
    resaltar(elemento, { variante: 'alerta', enfocar: false });
    hablar([MENSAJES.escudo, 'No transfieras fuera de la tienda.', 'No entregues claves.', 'Si dudas, llama a un familiar.']);
    parte('btn-escudo-cerrar').focus();
  }

  function bloquearMensajeFalso(evento) {
    evento.preventDefault();
    evento.stopImmediatePropagation();
    vibrar(VIBRACION_ESCUDO);
    actualizarParte('escudo-bloqueo', MENSAJES.bloqueo);
    hablar(MENSAJES.bloqueo);
  }

  function cerrarEscudo() {
    estado.escudoActivo = false;
    ocultarResaltado();
    estado.tienda.cerrarOfertaFalsa();
    mostrarBreve(MENSAJES.siguiente);
    ui.btnAyuda.focus();
  }

  /* ================= Errores: voz calmada, sin códigos y sin culpar a la persona ================= */
  // Usan la burbuja azul (no la de alerta): no son peligros.

  /** La IA no ve bien la pantalla. "Mover por mí" evita el gesto y vuelve a mirar (es un toque de la persona). */
  function errorNoSeVe() {
    estado.errorActivo = 'vista';
    estado.modo = 'inactivo';
    mostrarTarjeta({
      texto: MENSAJES.errorVista, ancla: anclaDelAsistente(),
      opciones: [{ etiqueta: 'Mover por mí', alTocar: moverPorMi }]
    });
    hablar(MENSAJES.errorVista);
  }

  function moverPorMi() {
    estado.errorActivo = null;
    ui.pagina.scrollTop += DESPLAZAMIENTO_MOVER_POR_MI;
    pedirAyuda(estado.peticion);
  }

  /** La página de la tienda se cayó: se resalta la flechita redonda para recargar. */
  function paginaCaida() {
    estado.errorActivo = 'caida';
    const recargar = ui.pagina.querySelector('#tf-recargar');
    estado.modo = 'mostrando';
    estado.instruccion = { elemento: recargar, permitido: null, paso: 'recargar', momento: Date.now() };
    mostrarTarjeta({ texto: MENSAJES.errorCaida, ancla: recargar });
    resaltar(recargar);
    hablar(MENSAJES.errorCaida);
  }

  /** Sin señal: la próxima vez que toque AYUDA se intenta de nuevo (con respaldo local si sigue sin red). */
  function sinSenal() {
    if (estado.escudoActivo) return;
    estado.errorActivo = 'senal';
    estado.modo = 'inactivo';
    mostrarTarjeta({ texto: MENSAJES.errorSenal, conAcciones: false, ancla: anclaDelAsistente() });
    hablar(MENSAJES.errorSenal);
  }

  /** Botones "Simular error" del panel de métricas (para el jurado). */
  function simularError(tipo) {
    cerrarModal(ui.metricas);
    if (tipo === 'vista') return errorNoSeVe();
    if (tipo === 'senal') return sinSenal();
    if (!estado.tienda.esTienda) abrirApp('tiendafacil');
    estado.tienda.simularCaida();
  }

  /* ================= La app avisa que cambió la pantalla ================= */

  /** Nunca muestra ayuda por su cuenta: solo actualiza el botón, las métricas y la burbuja breve. */
  function alCambiarTienda(accion) {
    const app = estado.tienda;
    ui.url.value = app.url();
    if (accion === 'caida') return paginaCaida();
    if (accion === 'recargar') estado.errorActivo = null;
    if (app.esTienda && app.estado().pantalla === 'exito' && accion === 'confirmar') sumarMetrica('comprasTerminadas');
    // Una instrucción cuyo elemento ya no está en pantalla se retira en silencio
    if (estado.instruccion && !(estado.instruccion.elemento && estado.instruccion.elemento.isConnected)) {
      estado.instruccion = null;
      estado.modo = 'inactivo';
      ocultarTarjeta();
      ocultarResaltado();
    }
    // Al salir de la pasarela, la advertencia de pausa ya no corresponde (no hay reactivación)
    if (!esDominioProtegido(app.url()) && parte('globo') && parte('globo').classList.contains('globo-alerta')) {
      estado.modo = 'inactivo';
      ocultarTarjeta();
    }
    // Tienda real: al cambiar de captura, el botón vuelve a su lugar (la zona anterior ya no está)
    if (app.esCapturaReal && accion === 'siguiente') { estado.altoBoton = null; aplicarPosicionBoton(); }
    actualizarBoton();
    colocarBurbuja();
  }

  /* ================= Modo "Tienda real" a pantalla completa ================= */

  const COLOR_TEMA = '#1D4ED8';
  const COLOR_TEMA_REAL = '#FFE600'; // se funde con el amarillo de la captura
  let pidioPantallaCompleta = false;

  /** Entra o sale del modo: sin chrome simulado (franja, dirección, barra de abajo) y color de barra amarillo. */
  function aplicarModoReal(activo) {
    document.body.classList.toggle('modo-real', activo);
    $('#telefono').classList.toggle('modo-real', activo);
    const tema = document.querySelector('meta[name="theme-color"]');
    if (tema) tema.setAttribute('content', activo ? COLOR_TEMA_REAL : COLOR_TEMA);
    pidioPantallaCompleta = false;
    if (!activo && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  /** Al primer toque dentro del modo, pantalla completa (si el navegador lo permite). */
  function pedirPantallaCompleta() {
    if (pidioPantallaCompleta || !document.body.classList.contains('modo-real')) return;
    pidioPantallaCompleta = true;
    const raiz = document.documentElement;
    if (raiz.requestFullscreen && !document.fullscreenElement) raiz.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }

  /** Botón "atrás" de Android: vuelve a la captura anterior (o sale del modo en la primera). */
  function alVolverAtras(evento) {
    const app = estado.tienda;
    if (!app || !app.esCapturaReal) return;
    const s = evento.state;
    const destino = s && s.sesion === app.sesion && typeof s.capturaReal === 'number' ? s.capturaReal : null;
    estado.instruccion = null;
    estado.modo = 'inactivo'; // sin burbuja, AYUDA vuelve a estar a la vista
    ocultarResaltado();
    ocultarTarjeta();
    if (destino === null) return abrirApp('inicio');
    app.irACaptura(destino);
  }

  /* Toque largo de 2 s en la esquina superior izquierda: menú discreto (Métricas / Créditos / Salir). */
  let temporizadorEsquina = null;

  function empezarToqueEsquina() {
    window.clearTimeout(temporizadorEsquina);
    temporizadorEsquina = window.setTimeout(abrirMenuDiscreto, 2000);
  }

  function cancelarToqueEsquina() {
    window.clearTimeout(temporizadorEsquina);
  }

  function abrirMenuDiscreto() {
    $('#creditos').hidden = true;
    abrirModal($('#menu-discreto'), '#menu-metricas');
  }

  /* ================= Apps del teléfono ================= */

  function abrirApp(idApp) {
    if (estado.tienda) estado.tienda.destruir();
    cerrarAsistente();
    estado.escudoActivo = false;
    estado.errorActivo = null;
    ui.pagina.scrollTop = 0;
    const app = Tiendas.montar(idApp, ui.pagina, alCambiarTienda, { alAbrirApp });
    estado.tienda = app;
    aplicarModoReal(Boolean(app.esCapturaReal));
    ui.url.hidden = Boolean(app.esInicio); // la pantalla de inicio no tiene dirección
    if (app.esTienda) metricas = { ...metricas, tienda: app.nombre };
    app.iniciar();
    actualizarBoton();
  }

  /** Tocar un ícono del inicio. "Pedir ayuda" es el botón AYUDA del inicio. */
  function alAbrirApp(idApp) {
    if (idApp === 'pasoapaso') return alTocarAyuda();
    abrirApp(idApp);
  }

  function volverAlInicio() {
    if (!ui.metricas.hidden) cerrarModal(ui.metricas);
    abrirApp('inicio');
  }

  /* ================= Modo "Compartir captura" (tiendas reales) ================= */

  let compartida = null; // { url, temporizador }

  /** Recibe una captura compartida desde otra app (share_target). Es una acción de la persona. */
  function recibirCapturaCompartida(archivo) {
    borrarCapturaCompartida();
    capturas = { ...capturas, tomadas: capturas.tomadas + 1 };
    compartida = { archivo, url: URL.createObjectURL(archivo), temporizador: null };
    compartida.temporizador = window.setTimeout(borrarCapturaCompartida, VIGENCIA_CAPTURA_COMPARTIDA_MS);
    ui.compartidoImagen.src = compartida.url;
    ui.compartidoMarca.hidden = true;
    ui.compartido.hidden = false;
    ui.compartidoTexto.textContent = MENSAJES.queNecesitas;
    const opciones = [
      { etiqueta: 'Quiero comprar algo', alTocar: () => analizarCompartida('comprar') },
      { etiqueta: 'No sé qué hacer aquí', alTocar: () => analizarCompartida('no_se') },
      { etiqueta: '¿Esto es seguro?', alTocar: () => analizarCompartida('seguridad') }
    ];
    ui.compartidoOpciones.replaceChildren(...opciones.map(crearBotonOpcion));
    hablar(MENSAJES.queNecesitas);
  }

  /** Reduce la imagen compartida a 720px de ancho, JPEG 0.7, solo en memoria. */
  async function imagenCompartidaEnBase64() {
    await ui.compartidoImagen.decode();
    const imagen = ui.compartidoImagen;
    const escala = Math.min(1, 720 / imagen.naturalWidth);
    let lienzo = document.createElement('canvas');
    lienzo.width = Math.round(imagen.naturalWidth * escala);
    lienzo.height = Math.round(imagen.naturalHeight * escala);
    const contexto = lienzo.getContext('2d');
    contexto.fillStyle = '#FFFFFF'; // JPEG no tiene transparencia: fondo blanco, no negro
    contexto.fillRect(0, 0, lienzo.width, lienzo.height);
    contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    const base64 = lienzo.toDataURL('image/jpeg', 0.7).split(',')[1];
    lienzo.width = 0;
    lienzo.height = 0;
    lienzo = null;
    return base64;
  }

  async function analizarCompartida(peticion) {
    if (!compartida) return;
    ui.compartidoOpciones.replaceChildren();
    ui.compartidoTexto.textContent = 'Mirando…';
    let imagen = await imagenCompartidaEnBase64();
    const datos = await IA.pedirInstruccion({ imagen, elementos: [], peticion, objetivo: estado.objetivo || '', modo: 'compartida' });
    imagen = null;
    if (!compartida) return;
    const texto = datos ? `${datos.texto} ${MENSAJES.compartidaFinal}` : MENSAJES.compartidaSinIA;
    if (datos && datos.caja) {
      Object.assign(ui.compartidoMarca.style, {
        left: `${datos.caja.x * 100}%`, top: `${datos.caja.y * 100}%`,
        width: `${datos.caja.ancho * 100}%`, height: `${datos.caja.alto * 100}%`
      });
      ui.compartidoMarca.hidden = false;
    }
    if (datos && datos.tipoMensaje === 'alerta_estafa') sumarMetrica('alertasEstafa');
    ui.compartidoTexto.textContent = texto;
    hablar(texto);
  }

  /** Borra la captura compartida: al cerrar o a los 2 minutos, lo que pase primero. */
  function borrarCapturaCompartida() {
    if (!compartida) return;
    window.clearTimeout(compartida.temporizador);
    URL.revokeObjectURL(compartida.url);
    ui.compartidoImagen.removeAttribute('src');
    ui.compartidoMarca.hidden = true;
    ui.compartido.hidden = true;
    compartida.archivo = null;
    compartida = null;
    capturas = { ...capturas, borradas: capturas.borradas + 1 };
  }

  /** Si la app se abrió desde "Compartir", pide la imagen al service worker (que no la guarda). */
  function revisarCapturaCompartida() {
    const parametros = new URLSearchParams(window.location.search);
    if (!parametros.has('compartido') || !('serviceWorker' in navigator)) return;
    window.history.replaceState(null, '', window.location.pathname);
    navigator.serviceWorker.ready.then((registro) => {
      const canal = new MessageChannel();
      canal.port1.onmessage = (mensaje) => {
        if (mensaje.data) return recibirCapturaCompartida(mensaje.data);
        // El teléfono pudo cerrar el service worker antes de entregarla: se avisa con calma
        ui.compartido.hidden = false;
        ui.compartidoTexto.textContent = 'No pude recibir la captura. Compártela de nuevo, por favor.';
        ui.compartidoOpciones.replaceChildren();
      };
      (navigator.serviceWorker.controller || registro.active).postMessage('dame-la-captura', [canal.port2]);
    });
  }

  /* ================= Ajustes, métricas y modales ================= */

  function cambiarTamanoTexto(boton) {
    document.documentElement.style.fontSize = ESCALAS_TEXTO[boton.dataset.escala];
    document.querySelectorAll('.btn-texto').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
    colocarBurbuja();
  }

  function alternarOpcion(boton, campo, nombre) {
    estado[campo] = !estado[campo];
    boton.setAttribute('aria-pressed', String(estado[campo]));
    boton.textContent = `${nombre}: ${estado[campo] ? 'sí' : 'no'}`;
    if (campo === 'vozActiva' && !estado.vozActiva) callar();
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
    const fuente = estado.ultimaFuente || 'todavía no pide ayuda';
    const resumen = [
      ['Capturas tomadas / borradas / guardadas', `${capturas.tomadas} / ${capturas.borradas} / ${capturasGuardadas.length}`],
      ['Datos ocultos', `${m.camposOcultos} (ejemplo: Tarjeta: ${Captura.TAPADO})`],
      ['Veces que pidió ayuda', String(m.pedidosAyuda)],
      ['Fuente de la última ayuda', fuente]
    ];
    const errores = Object.entries(m.erroresPorPaso).map(([paso, n]) => `${paso}: ${n}`).join(' · ') || 'Ninguno';
    const filas = [
      ['Tienda usada', m.tienda || 'Ninguna todavía'],
      ['Compras terminadas', String(m.comprasTerminadas)],
      ['Alertas de estafa detectadas', String(m.alertasEstafa)],
      ['Respuestas', `IA real: ${m.respuestasIA} · Respaldo: ${m.respuestasRespaldo}`],
      ['Toques equivocados', errores],
      ['Veces que tocó "Repetir" / "No entiendo"', `${m.repetir} / ${m.noEntiendo}`],
      ['Llamadas a familiar (simuladas)', String(m.llamadasFamiliar)]
    ];
    ui.metricasResumen.replaceChildren(...resumen.flatMap(([t, v]) => filaMetrica(t, v)));
    ui.metricasLista.replaceChildren(...filas.flatMap(([t, v]) => filaMetrica(t, v)));
    ui.vistaIa.textContent = estado.ultimosElementos.length
      ? JSON.stringify(estado.ultimosElementos.map(({ id, texto, tipo }) => ({ id, texto, tipo })), null, 2)
      : '(Todavía no se ha pedido ayuda en esta pantalla)';
    ui.detalle.hidden = true;
    ui.btnDetalle.setAttribute('aria-expanded', 'false');
  }

  function alternarDetalle() {
    ui.detalle.hidden = !ui.detalle.hidden;
    ui.btnDetalle.setAttribute('aria-expanded', String(!ui.detalle.hidden));
  }

  let focoAntesDelModal = null;

  function modalAbierto() {
    if (!ui.metricas.hidden) return ui.metricas;
    if (!ui.ajustes.hidden) return ui.ajustes;
    if (!$('#menu-discreto').hidden) return $('#menu-discreto');
    return null;
  }

  function abrirModal(modal, selectorFoco) {
    focoAntesDelModal = document.activeElement;
    modal.hidden = false;
    modal.querySelector(selectorFoco).focus({ preventScroll: true });
    modal.querySelector('.panel-modal').scrollTop = 0; // que nada quede cortado arriba
  }

  function cerrarModal(modal) {
    modal.hidden = true;
    if (focoAntesDelModal && document.contains(focoAntesDelModal)) focoAntesDelModal.focus();
  }

  function abrirMetricas() {
    if (!ui.ajustes.hidden) ui.ajustes.hidden = true;
    $('#menu-discreto').hidden = true;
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
    metricas = crearMetricas();
    capturas = { tomadas: 0, borradas: 0 };
    estado.objetivo = null;
    estado.ultimaFuente = '';
    actualizarFranja();
    abrirApp('inicio');
  }

  /* ================= Incorporación (pantalla 0) ================= */

  function abrirEnlaceDelFamiliar() {
    ui.incChat.hidden = true;
    ui.incListo.hidden = false;
    $('#inc-listo-titulo').focus();
  }

  /** "Está bien" (permiso único): primer contacto hablado, dentro de ese toque. */
  function terminarIncorporacion() {
    ui.incorporacion.hidden = true;
    ui.pantallaApp.hidden = false;
    ui.barraNav.hidden = false;
    abrirApp('inicio');
    mostrarTarjeta({ texto: MENSAJES.bienvenidaGlobo, ancla: '#app-pasoapaso', modo: 'pie' });
    $('#app-pasoapaso').focus();
    hablar(MENSAJES.bienvenida);
  }

  /* ================= PWA ================= */

  function registrarServiceWorker() {
    const esWeb = window.location.protocol === 'https:' || window.location.protocol === 'http:';
    if (!esWeb || !('serviceWorker' in navigator)) return; // con doble clic (file://) no aplica
    navigator.serviceWorker.register('service-worker.js').catch(() => { /* sigue funcionando sin caché */ });
  }

  /* ================= Conexión de eventos ================= */

  /** Los botones de la burbuja se vuelven a crear en cada ayuda: se escuchan desde el contenedor. */
  function alClicEnBurbuja(evento) {
    const boton = evento.target.closest('[data-accion-globo]');
    if (!boton) return;
    const acciones = {
      repetir, 'no-entiendo': noEntiendo, ocultar: ocultarAsistente,
      'cerrar-escudo': cerrarEscudo, cambiar: cambiarObjetivo
    };
    if (acciones[boton.dataset.accionGlobo]) acciones[boton.dataset.accionGlobo]();
  }

  function conectarEventos() {
    $('#inc-enlace').addEventListener('click', abrirEnlaceDelFamiliar);
    $('#inc-empezar').addEventListener('click', terminarIncorporacion);
    ui.btnAyuda.addEventListener('click', alTocarAyuda);
    ui.btnAyuda.addEventListener('pointerdown', alEmpezarArrastre);
    ui.btnAyuda.addEventListener('pointermove', alArrastrar);
    ui.btnAyuda.addEventListener('pointerup', alSoltarArrastre);
    ui.btnAyuda.addEventListener('pointercancel', () => { arrastre = null; ui.btnAyuda.classList.remove('arrastrando'); });
    ui.tarjeta.addEventListener('click', alClicEnBurbuja);
    $('#compartido-cerrar').addEventListener('click', borrarCapturaCompartida);
    document.querySelectorAll('.btn-lado').forEach((b) => b.addEventListener('click', () => cambiarLadoBoton(b.dataset.lado)));
    document.querySelectorAll('[data-simular]').forEach((b) => b.addEventListener('click', () => simularError(b.dataset.simular)));
    $('#btn-inicio').addEventListener('click', volverAlInicio);
    $('#btn-ajustes').addEventListener('click', () => abrirModal(ui.ajustes, '#btn-ajustes-cerrar'));
    $('#btn-ajustes-cerrar').addEventListener('click', () => cerrarModal(ui.ajustes));
    $('#btn-metricas').addEventListener('click', abrirMetricas);
    ui.btnDetalle.addEventListener('click', alternarDetalle);
    $('#btn-metricas-cerrar').addEventListener('click', () => cerrarModal(ui.metricas));
    $('#btn-reiniciar').addEventListener('click', reiniciarDemo);
    $('#btn-voz').addEventListener('click', (e) => alternarOpcion(e.currentTarget, 'vozActiva', 'Voz'));
    $('#btn-vibracion').addEventListener('click', (e) => alternarOpcion(e.currentTarget, 'vibracionActiva', 'Vibración'));
    document.querySelectorAll('.btn-texto').forEach((b) => b.addEventListener('click', () => cambiarTamanoTexto(b)));
    ui.pagina.addEventListener('click', alClicEnPagina, true); // fase de captura: antes que la app
    document.addEventListener('pointerdown', pedirPantallaCompleta, true);
    window.addEventListener('popstate', alVolverAtras);
    const esquina = $('#esquina-secreta');
    esquina.addEventListener('pointerdown', empezarToqueEsquina);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((tipo) => esquina.addEventListener(tipo, cancelarToqueEsquina));
    esquina.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirMenuDiscreto(); } });
    $('#menu-metricas').addEventListener('click', abrirMetricas);
    $('#menu-creditos').addEventListener('click', () => { $('#creditos').hidden = false; });
    $('#menu-salir').addEventListener('click', () => { cerrarModal($('#menu-discreto')); abrirApp('inicio'); });
    $('#menu-cerrar').addEventListener('click', () => cerrarModal($('#menu-discreto')));
    document.addEventListener('keydown', alPresionarTecla);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', ajustarAlTeclado);
    window.addEventListener('resize', () => {
      ajustarAlTeclado();
      aplicarPosicionBoton(); // también al girar el teléfono
      if (estado.tienda && estado.tienda.reposicionar) estado.tienda.reposicionar();
      evitarQueElBotonTape();
      colocarBurbuja();
    });
  }

  conectarEventos();
  window.PasoVoz.cargar();
  actualizarFranja();
  registrarServiceWorker();
  revisarCapturaCompartida();
  window.requestAnimationFrame(seguirResaltado);

  // Punto de entrada para pruebas automáticas del modo "Compartir captura" (no expone datos)
  window.PasoAPaso = Object.freeze({ recibirCapturaCompartida });
})();
