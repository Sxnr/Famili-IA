'use strict';
/*
 * app.js — El asistente "Paso a Paso" (extensión de Chrome simulada).
 *
 * Máquina de estados del asistente (estado.modo):
 *   inactivo ──PEDIR AYUDA──▶ preguntando ──elige "Zapatillas"──▶ guiando
 *   guiando ──llega a compra exitosa──▶ terminado
 * Banderas que pausan la guía sin perder el paso:
 *   estado.pausado      → página de pago externo o banco (no mira)
 *   estado.escudoActivo → apareció un mensaje falso (modo escudo)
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
  const ESCALAS_TEXTO = { '1': '125%', '1.2': '150%', '1.4': '175%' }; // 20px, 24px, 28px
  const SELECTOR_ENFOCABLE = 'input:not([type="hidden"]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const SELECTOR_INTERACTIVO = 'button, a, input, select, textarea, [data-accion]';

  const MENSAJES = Object.freeze({
    bienvenida: 'Hola, soy Paso a Paso. Cuando no sepas qué hacer en una tienda, toca el botón azul que dice Pedir ayuda y yo te digo dónde tocar, de a un paso.',
    pregunta: '¿Qué quieres comprar?',
    error: 'Esa no era. No pasa nada, volvamos un paso atrás.',
    familiar: 'No estoy seguro de cómo ayudarte. ¿Quieres llamar a un familiar?',
    llamando: 'Llamando a tu familiar... (llamada simulada)',
    pausa: 'Aquí no miro. Recuerda: nunca compartas tu clave con nadie.',
    soloTiendas: 'Paso a Paso solo funciona en tiendas online',
    exito: '¡Lo lograste! Hiciste la compra por tu cuenta.',
    escudo: 'Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.',
    bloqueo: 'Lo bloqueé. Ese mensaje es falso: quería que mandaras tu dinero fuera de la tienda. Así se hacen las estafas.',
    escuche: 'Escuché: zapatillas.'
  });

  const $ = (selector) => document.querySelector(selector);
  const ui = {
    incorporacion: $('#incorporacion'), incChat: $('#inc-chat'), incListo: $('#inc-listo'),
    app: $('#app'), pagina: $('#pagina'), url: $('#url'),
    iconoExtension: $('#icono-extension'), estadoExtension: $('#estado-extension'),
    btnAyuda: $('#btn-ayuda'), btnAyudaTexto: $('#btn-ayuda-texto'),
    tarjeta: $('#tarjeta'), progreso: $('#tarjeta-progreso'), aviso: $('#tarjeta-aviso'),
    texto: $('#tarjeta-texto'), explicacion: $('#tarjeta-explicacion'),
    opciones: $('#tarjeta-opciones'), acciones: $('#tarjeta-acciones'), escuchando: $('#escuchando'),
    escudo: $('#escudo'), escudoBloqueo: $('#escudo-bloqueo'),
    spotlight: $('#spotlight'), metricas: $('#metricas'),
    metricasLista: $('#metricas-lista'), vistaIa: $('#vista-ia')
  };

  // Estado del asistente (un solo objeto, se cambia solo con las funciones de abajo)
  const estado = {
    demo: 'tiendafacil', tienda: null, modo: 'inactivo', indicePaso: 0,
    producto: 'zapatillas', pausado: false, escudoActivo: false,
    selectorActual: null, selectorPermitido: null, ultimaEstructura: null,
    vozActiva: true, ultimoHablado: '', textoPendiente: '', temporizadorMicrofono: null
  };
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

  /* ================= Voz (Web Speech API) ================= */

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

  /** Lee en voz alta. Si no hay voces, el asistente funciona solo con texto. */
  function hablar(texto) {
    estado.ultimoHablado = texto;
    if (!estado.vozActiva || !('speechSynthesis' in window)) return;
    const voz = elegirVoz();
    if (!voz) {
      // Chrome carga las voces de forma asíncrona: se lee cuando lleguen
      estado.textoPendiente = texto;
      return;
    }
    estado.textoPendiente = '';
    try {
      window.speechSynthesis.cancel();
      const frase = new SpeechSynthesisUtterance(texto);
      frase.voice = voz;
      frase.lang = voz.lang;
      frase.rate = 0.9;
      window.speechSynthesis.speak(frase);
    } catch (error) {
      // Sin voz disponible: seguimos solo con texto
    }
  }

  function callar() {
    estado.textoPendiente = '';
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  /* ================= Lectura de la página (simulación de la IA) ================= */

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

  /**
   * Lee la estructura de la página (como lo haría la extensión real con el
   * DOM o el árbol de accesibilidad; NUNCA con capturas de pantalla).
   */
  function leerEstructuraPagina() {
    const url = estado.tienda.url();
    const elementos = Array.from(ui.pagina.querySelectorAll('h1, h2, button, input, [role="dialog"]'))
      .map(describirElemento);
    return { url, dominio: obtenerDominio(url), elementos };
  }

  /** Lee y oculta los datos sensibles ANTES de "enviar" a la IA. */
  function analizarPagina() {
    const estructura = ocultarCamposSensibles(leerEstructuraPagina());
    estado.ultimaEstructura = estructura;
    metricas = { ...metricas, camposOcultos: Math.max(metricas.camposOcultos, estructura.camposOcultos) };
    return estructura;
  }

  /**
   * interpretarPantalla(estructuraPagina, pasoGenerico)
   *
   * HOY (prototipo): usa el mapeador de la tienda (tiendas.js) para ubicar el
   * elemento del paso. Devuelve el mismo formato que devolvería la IA.
   *
   * VERSIÓN REAL: la extensión lee la estructura de la página (DOM / árbol de
   * accesibilidad, no capturas), oculta los datos sensibles con
   * ocultarCamposSensibles() y se la pasa a un modelo de IA junto con el paso
   * genérico. El modelo responde JSON:
   *   { "paso": "agregar", "texto": "Toca el botón morado...", "selector": "#...", "confianza": 0.92 }
   * Si confianza < 0.7, el asistente no adivina: ofrece llamar a un familiar.
   * La IA nunca inventa el camino: solo UBICA el paso que dice el guion.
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

  /* ================= Spotlight ================= */

  let objetivoResaltado = null;

  function prefiereMenosMovimiento() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function resaltar(selector, opciones) {
    const { variante = 'guia', enfocar = true } = opciones || {};
    const elemento = selector && ui.pagina.querySelector(selector);
    if (!elemento) return ocultarResaltado();
    objetivoResaltado = elemento;
    ui.spotlight.hidden = false;
    ui.spotlight.dataset.objetivo = selector;
    ui.spotlight.classList.toggle('spotlight-alerta', variante === 'alerta');
    elemento.scrollIntoView({ block: 'center', behavior: prefiereMenosMovimiento() ? 'auto' : 'smooth' });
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

  function posicionarResaltado() {
    if (!objetivoResaltado || ui.spotlight.hidden) return;
    const margen = 8;
    const r = objetivoResaltado.getBoundingClientRect();
    Object.assign(ui.spotlight.style, {
      top: `${r.top - margen}px`, left: `${r.left - margen}px`,
      width: `${r.width + margen * 2}px`, height: `${r.height + margen * 2}px`
    });
  }

  function seguirResaltado() {
    posicionarResaltado();
    window.requestAnimationFrame(seguirResaltado);
  }

  /** Tras redibujar la tienda, el elemento es nuevo: hay que volver a ubicarlo. */
  function reubicarResaltado() {
    if (!ui.spotlight.hidden && ui.spotlight.dataset.objetivo) {
      const selector = ui.spotlight.dataset.objetivo;
      const variante = ui.spotlight.classList.contains('spotlight-alerta') ? 'alerta' : 'guia';
      resaltar(selector, { variante, enfocar: false });
    }
  }

  /* ================= Tarjeta ================= */

  function mostrarTarjeta({ texto, aviso = '', progreso = '', conAcciones = true, opciones = [] }) {
    ui.tarjeta.hidden = false;
    ui.aviso.hidden = !aviso;
    ui.aviso.textContent = aviso;
    ui.texto.textContent = texto;
    ui.explicacion.hidden = true;
    ui.explicacion.textContent = '';
    ui.progreso.textContent = progreso;
    ui.acciones.hidden = !conAcciones;
    dibujarOpciones(opciones);
  }

  function dibujarOpciones(opciones) {
    ui.opciones.replaceChildren(...opciones.map(({ etiqueta, alTocar, clase, nombreAccesible }) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = clase || 'btn-asistente btn-opcion';
      boton.textContent = etiqueta;
      if (nombreAccesible) boton.setAttribute('aria-label', nombreAccesible);
      boton.addEventListener('click', alTocar);
      return boton;
    }));
  }

  function textoProgreso() {
    return `Paso ${Math.min(estado.indicePaso + 1, GUION.length)} de ${GUION.length}`;
  }

  /* ================= Flujo principal ================= */

  function alTocarPedirAyuda() {
    if (!estado.tienda || !estado.tienda.esTienda) return;
    if (estado.escudoActivo) return $('#btn-escudo-cerrar').focus();
    if (estado.modo === 'guiando') return mostrarPasoActual({ hablarDeNuevo: true });
    if (esDominioProtegido(estado.tienda.url())) return pausarPorPrivacidad(true);
    preguntarQueComprar();
  }

  function preguntarQueComprar() {
    estado.modo = 'preguntando';
    ocultarResaltado();
    mostrarTarjeta({
      texto: MENSAJES.pregunta,
      conAcciones: false,
      opciones: [
        { etiqueta: 'Zapatillas', alTocar: () => empezarGuia('zapatillas') },
        {
          etiqueta: '🎤 Decirlo con mi voz', clase: 'btn-secundario btn-opcion',
          nombreAccesible: 'Decir con mi voz lo que quiero comprar', alTocar: escucharMicrofono
        }
      ]
    });
    hablar(MENSAJES.pregunta);
    ui.opciones.querySelector('button').focus();
  }

  /** Micrófono simulado: solo escucha al apretar el botón y lo muestra. */
  function escucharMicrofono(evento) {
    const boton = evento.currentTarget;
    boton.disabled = true;
    ui.escuchando.hidden = false;
    callar();
    estado.temporizadorMicrofono = window.setTimeout(() => {
      estado.temporizadorMicrofono = null;
      ui.escuchando.hidden = true;
      if (estado.modo === 'preguntando') empezarGuia('zapatillas', MENSAJES.escuche);
    }, DEMORA_MICROFONO_MS);
  }

  /** Si la persona ya avanzó sola, el asistente parte desde donde está. */
  function pasoSegunPantalla(estadoTienda) {
    const indice = (id) => GUION.findIndex((p) => p.id === id);
    const mapa = {
      inicio: estadoTienda.menuAbierto ? indice('escribir') : indice('buscar'),
      resultados: indice('elegirProducto'),
      ficha: estadoTienda.carrito.length ? indice('irCarrito') : estadoTienda.talla ? indice('agregar') : indice('elegirTalla'),
      carrito: estadoTienda.carrito.length ? indice('pagar') : indice('buscar'),
      pago: indice('confirmar')
    };
    return mapa[estadoTienda.pantalla] !== undefined ? mapa[estadoTienda.pantalla] : 0;
  }

  function empezarGuia(producto, aviso) {
    estado.modo = 'guiando';
    estado.producto = producto;
    estado.indicePaso = pasoSegunPantalla(estado.tienda.estado());
    metricas = { ...metricas, inicio: metricas.inicio || Date.now() };
    analizarPagina();
    mostrarPasoActual({ aviso });
  }

  function mostrarPasoActual({ aviso = '', hablarDeNuevo = true } = {}) {
    if (estado.escudoActivo || estado.pausado) return;
    const paso = GUION[estado.indicePaso];
    if (!paso) return;
    const resultado = interpretarPantalla(estado.ultimaEstructura || analizarPagina(), paso);
    if (resultado.confianza < UMBRAL_CONFIANZA) return ofrecerFamiliar();
    estado.selectorActual = resultado.selector;
    estado.selectorPermitido = resultado.permitido;
    mostrarTarjeta({ texto: resultado.texto, aviso, progreso: textoProgreso() });
    resaltar(resultado.selector);
    if (hablarDeNuevo) hablar(aviso ? `${aviso} ${resultado.texto}` : resultado.texto);
  }

  /** Avanza si la acción de la tienda corresponde al paso actual (o a uno siguiente). */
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
    mostrarTarjeta({ texto: MENSAJES.exito, progreso: 'Compra terminada', conAcciones: false });
    hablar(MENSAJES.exito);
  }

  /** La tienda avisa cada vez que cambia algo. */
  function alCambiarTienda(accion) {
    const url = estado.tienda.url();
    ui.url.value = url;
    if (!estado.tienda.esTienda) return;
    if (esDominioProtegido(url)) {
      avanzarSiCorresponde(accion);
      return pausarPorPrivacidad(false);
    }
    const veniaDePausa = estado.pausado;
    estado.pausado = false;
    actualizarIconoExtension();
    const estructura = analizarPagina();
    const guiando = estado.modo === 'guiando';
    const avanzo = guiando && avanzarSiCorresponde(accion);
    const selectorEstafa = detectarEstafa(estructura);
    if (selectorEstafa && !estado.escudoActivo) return activarEscudo(selectorEstafa);
    if (!guiando) return;
    if (estado.tienda.estado().pantalla === 'exito') return finalizarCompra();
    if (avanzo || veniaDePausa) return mostrarPasoActual();
    if (estado.selectorActual && !ui.pagina.querySelector(estado.selectorActual)) {
      // La persona cambió la pantalla (p. ej. cerró el menú): el guion se reubica sin contar error
      estado.indicePaso = pasoSegunPantalla(estado.tienda.estado());
      return mostrarPasoActual();
    }
    reubicarResaltado();
  }

  /* ================= Errores y ayuda ================= */

  function alClicEnPagina(evento) {
    if (evento.target.closest('[data-falso]')) return bloquearMensajeFalso(evento);
    if (estado.modo !== 'guiando' || estado.pausado) return;
    const esInteractivo = evento.target.closest(SELECTOR_INTERACTIVO);
    if (!esInteractivo) return; // tocar un espacio vacío no cuenta como error
    if (estado.escudoActivo) return detenerEvento(evento);
    const objetivo = estado.selectorActual && ui.pagina.querySelector(estado.selectorActual);
    if (objetivo && objetivo.contains(evento.target)) return;
    const permitido = estado.selectorPermitido && ui.pagina.querySelector(estado.selectorPermitido);
    if (permitido && permitido.contains(evento.target)) return; // p. ej. cambiar de talla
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
    if (errores >= MAX_ERRORES) return ofrecerFamiliar();
    mostrarPasoActual({ aviso: MENSAJES.error });
  }

  function ofrecerFamiliar() {
    mostrarTarjeta({
      texto: MENSAJES.familiar,
      progreso: textoProgreso(),
      opciones: [
        { etiqueta: '📞 Llamar a un familiar', alTocar: llamarFamiliar },
        { etiqueta: 'Seguir intentando', clase: 'btn-secundario btn-opcion', alTocar: () => mostrarPasoActual() }
      ]
    });
    hablar(MENSAJES.familiar);
  }

  function llamarFamiliar() {
    sumarMetrica('llamadasFamiliar');
    ui.aviso.hidden = false;
    ui.aviso.textContent = MENSAJES.llamando;
    hablar(MENSAJES.llamando);
  }

  function repetir() {
    sumarMetrica('repetir');
    if (estado.modo === 'guiando' && !estado.pausado) {
      const paso = GUION[estado.indicePaso];
      if (paso) resaltar(estado.selectorActual, { enfocar: false });
    }
    hablar(estado.ultimoHablado || ui.texto.textContent);
  }

  function noEntiendo() {
    sumarMetrica('noEntiendo');
    const paso = GUION[estado.indicePaso];
    const explicacion = estado.modo === 'guiando' && paso
      ? completarTexto(paso.explicacion, estado.producto)
      : 'Toca el botón azul PEDIR AYUDA y te digo qué hacer.';
    ui.explicacion.hidden = false;
    ui.explicacion.textContent = explicacion;
    hablar(explicacion);
  }

  function cerrarAsistente() {
    window.clearTimeout(estado.temporizadorMicrofono);
    estado.temporizadorMicrofono = null;
    estado.modo = 'inactivo';
    estado.selectorActual = null;
    ui.tarjeta.hidden = true;
    ui.escuchando.hidden = true;
    ocultarResaltado();
    callar();
  }

  /* ================= Privacidad: pausa en pagos externos ================= */

  function pausarPorPrivacidad(mostrarSiempre) {
    estado.pausado = true;
    actualizarIconoExtension();
    ocultarResaltado();
    if (estado.modo !== 'guiando' && !mostrarSiempre) return;
    mostrarTarjeta({ texto: MENSAJES.pausa, aviso: 'Paso a Paso está en pausa', progreso: 'En pausa', conAcciones: false });
    ui.tarjeta.classList.add('tarjeta-pausa');
    hablar(MENSAJES.pausa);
  }

  function actualizarIconoExtension() {
    ui.tarjeta.classList.remove('tarjeta-pausa');
    const enTienda = estado.tienda && estado.tienda.esTienda;
    const texto = !enTienda ? 'Inactiva' : estado.pausado ? 'En pausa' : 'Activa';
    ui.estadoExtension.textContent = texto;
    ui.iconoExtension.setAttribute('aria-label', `Extensión Paso a Paso: ${texto}`);
    ui.iconoExtension.classList.toggle('icono-pausa', Boolean(estado.pausado));
  }

  /* ================= Modo escudo ================= */

  function activarEscudo(selector) {
    estado.escudoActivo = true;
    metricas = { ...metricas, escudoMostrado: true };
    ui.tarjeta.hidden = true;
    ui.escudo.hidden = false;
    ui.escudoBloqueo.hidden = true;
    resaltar(selector, { variante: 'alerta', enfocar: false });
    hablar(`${MENSAJES.escudo} No transfieras fuera de la tienda. No entregues claves. Si dudas, llama a un familiar.`);
    $('#btn-escudo-cerrar').focus();
  }

  function bloquearMensajeFalso(evento) {
    detenerEvento(evento);
    metricas = { ...metricas, cayoEnFalso: true };
    if (!estado.escudoActivo) activarEscudo('[data-falso]');
    ui.escudoBloqueo.hidden = false;
    ui.escudoBloqueo.textContent = MENSAJES.bloqueo;
    hablar(MENSAJES.bloqueo);
  }

  function cerrarEscudo() {
    estado.escudoActivo = false;
    ui.escudo.hidden = true;
    ocultarResaltado();
    estado.tienda.cerrarOfertaFalsa();
    analizarPagina();
    if (estado.modo === 'guiando') {
      ui.tarjeta.hidden = false;
      mostrarPasoActual();
    } else if (estado.modo !== 'inactivo') {
      ui.tarjeta.hidden = false;
    } else {
      ui.btnAyuda.focus();
    }
  }

  /* ================= Demo, tamaño de texto y métricas ================= */

  function montarDemo(idDemo) {
    if (estado.tienda) estado.tienda.destruir();
    cerrarAsistente();
    Object.assign(estado, { demo: idDemo, pausado: false, escudoActivo: false, indicePaso: 0, ultimaEstructura: null });
    ui.escudo.hidden = true;
    const tienda = Tiendas.montar(idDemo, ui.pagina, alCambiarTienda);
    estado.tienda = tienda;
    metricas = crearMetricas(tienda.nombre);
    tienda.iniciar();
    actualizarDisponibilidad();
    document.querySelectorAll('.btn-demo').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.demo === idDemo)));
  }

  /** En sitios que no son tiendas (Correo) el botón queda desactivado. */
  function actualizarDisponibilidad() {
    const enTienda = estado.tienda.esTienda;
    ui.btnAyuda.disabled = !enTienda;
    ui.btnAyudaTexto.textContent = enTienda ? 'PEDIR AYUDA' : MENSAJES.soloTiendas;
    ui.btnAyuda.classList.toggle('btn-ayuda-inactivo', !enTienda);
    ui.iconoExtension.disabled = !enTienda;
    actualizarIconoExtension();
  }

  function cambiarTamanoTexto(boton) {
    document.documentElement.style.fontSize = ESCALAS_TEXTO[boton.dataset.escala];
    document.querySelectorAll('.btn-texto').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
  }

  function alternarVoz(boton) {
    estado.vozActiva = !estado.vozActiva;
    boton.setAttribute('aria-pressed', String(estado.vozActiva));
    boton.textContent = estado.vozActiva ? 'Voz: sí' : 'Voz: no';
    if (!estado.vozActiva) callar();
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
      ['Tienda usada', m.tienda],
      ['Tiempo total', tiempo + (m.inicio && !m.fin ? ' (en curso)' : '')],
      ['Errores por paso', errores],
      ['Veces que tocó "Repetir"', String(m.repetir)],
      ['Veces que tocó "No entiendo"', String(m.noEntiendo)],
      ['Llamadas a familiar (simuladas)', String(m.llamadasFamiliar)],
      ['Modo escudo mostrado', m.escudoMostrado ? 'Sí' : 'No'],
      ['Cayó en el mensaje falso', m.cayoEnFalso ? 'Sí (bloqueado)' : 'No'],
      ['Datos ocultos', `${m.camposOcultos} campos`]
    ];
    ui.metricasLista.replaceChildren(...filas.flatMap(([t, v]) => filaMetrica(t, v)));
    const campos = estado.ultimaEstructura
      ? estado.ultimaEstructura.elementos.filter((e) => e.tipo === 'campo')
      : [];
    ui.vistaIa.textContent = campos.length
      ? JSON.stringify(campos.map(({ nombre, valor }) => ({ nombre, valor })), null, 2)
      : '(En esta pantalla no hay campos de formulario)';
  }

  let focoAntesDeMetricas = null;

  function abrirMetricas() {
    focoAntesDeMetricas = document.activeElement;
    dibujarMetricas();
    ui.metricas.hidden = false;
    $('#btn-metricas-cerrar').focus();
  }

  function cerrarMetricas() {
    ui.metricas.hidden = true;
    if (focoAntesDeMetricas) focoAntesDeMetricas.focus();
  }

  /** Mantiene el foco de teclado dentro del panel de métricas mientras está abierto. */
  function atraparFocoEnMetricas(evento) {
    const enfocables = Array.from(ui.metricas.querySelectorAll('button, [tabindex="0"]'));
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    } else if (!ui.metricas.contains(document.activeElement)) {
      evento.preventDefault();
      primero.focus();
    }
  }

  function alPresionarTecla(evento) {
    if (evento.key === 'Escape' && !ui.metricas.hidden) return cerrarMetricas();
    if (evento.key === 'Tab' && !ui.metricas.hidden) return atraparFocoEnMetricas(evento);
    const escribiendo = evento.target.closest('input, textarea, select');
    const tecla = evento.key && evento.key.toLowerCase();
    if (tecla === 'm' && !escribiendo && !evento.ctrlKey && !evento.metaKey && !evento.altKey && ui.app.hidden === false) {
      if (ui.metricas.hidden) abrirMetricas();
      else cerrarMetricas();
    }
  }

  /* ================= Incorporación (pantalla 0) ================= */

  function abrirEnlaceDelFamiliar() {
    ui.incChat.hidden = true;
    ui.incListo.hidden = false;
    $('#inc-listo-titulo').focus();
  }

  function terminarIncorporacion() {
    ui.incorporacion.hidden = true;
    ui.app.hidden = false;
    montarDemo(estado.demo);
    // Primer contacto hablado, sin tutorial: una frase y el botón Repetir
    mostrarTarjeta({ texto: MENSAJES.bienvenida, progreso: 'Bienvenida' });
    ui.btnAyuda.focus();
    hablar(MENSAJES.bienvenida);
  }

  /* ================= Conexión de eventos ================= */

  function conectarEventos() {
    $('#inc-enlace').addEventListener('click', abrirEnlaceDelFamiliar);
    $('#inc-empezar').addEventListener('click', terminarIncorporacion);
    ui.btnAyuda.addEventListener('click', alTocarPedirAyuda);
    ui.iconoExtension.addEventListener('click', alTocarPedirAyuda);
    $('#btn-repetir').addEventListener('click', repetir);
    $('#btn-no-entiendo').addEventListener('click', noEntiendo);
    $('#btn-cerrar').addEventListener('click', cerrarAsistente);
    $('#btn-escudo-cerrar').addEventListener('click', cerrarEscudo);
    $('#btn-metricas').addEventListener('click', abrirMetricas);
    $('#btn-metricas-cerrar').addEventListener('click', cerrarMetricas);
    $('#btn-reiniciar').addEventListener('click', () => { cerrarMetricas(); montarDemo(estado.demo); });
    $('#btn-voz').addEventListener('click', (e) => alternarVoz(e.currentTarget));
    document.querySelectorAll('.btn-demo').forEach((b) => b.addEventListener('click', () => montarDemo(b.dataset.demo)));
    document.querySelectorAll('.btn-texto').forEach((b) => b.addEventListener('click', () => cambiarTamanoTexto(b)));
    ui.pagina.addEventListener('click', alClicEnPagina, true); // fase de captura: antes que la tienda
    document.addEventListener('keydown', alPresionarTecla);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => {
        if (estado.textoPendiente) hablar(estado.textoPendiente);
      };
    }
  }

  conectarEventos();
  window.requestAnimationFrame(seguirResaltado);
})();
