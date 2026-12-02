'use strict';
/*
 * app.js — El asistente "Paso a Paso" (app móvil PWA, con un teléfono simulado).
 *
 * Máquina de estados del asistente (estado.modo):
 *   inactivo ──PEDIR AYUDA──▶ preguntando ──elige "Zapatillas"──▶ guiando
 *   guiando ──llega a compra exitosa──▶ terminado
 * Banderas que pausan la guía sin perder el paso:
 *   estado.pausado      → banco o pago externo (no mira)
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
  const VIBRACION_ERROR = 120;
  const VIBRACION_ESCUDO = [150, 100, 150];
  const ESCALAS_TEXTO = { '1': '125%', '1.2': '150%', '1.4': '175%' }; // 20px, 24px, 28px
  const SELECTOR_ENFOCABLE = 'input:not([type="hidden"]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const SELECTOR_INTERACTIVO = 'button, a, input, select, textarea, [data-accion], [data-abrir-app]';

  const MENSAJES = Object.freeze({
    bienvenida: 'Hola, soy Paso a Paso. Cuando no sepas qué hacer en una tienda, toca el botón azul que dice Pedir ayuda y yo te digo dónde tocar, de a un paso.',
    pregunta: '¿Qué quieres comprar?',
    error: 'Esa no era. No pasa nada, volvamos un paso atrás.',
    familiar: 'No estoy seguro de cómo ayudarte. ¿Quieres llamar a un familiar?',
    llamando: 'Llamando a tu familiar... (llamada simulada)',
    pausa: 'Aquí no miro. Recuerda: nunca compartas tu clave con nadie.',
    exito: '¡Lo lograste! Hiciste la compra por tu cuenta.',
    escudo: 'Cuidado. Ninguna tienda te pedirá transferir fuera del sitio. No lo hagas.',
    bloqueo: 'Lo bloqueé. Ese mensaje es falso: quería que mandaras tu dinero fuera de la tienda. Así se hacen las estafas.',
    escuche: 'Escuché: zapatillas.'
  });

  const $ = (selector) => document.querySelector(selector);
  const ui = {
    incorporacion: $('#incorporacion'), incChat: $('#inc-chat'), incListo: $('#inc-listo'),
    contenido: $('#contenido'), pantallaApp: $('#pantalla-app'), barraNav: $('#barra-navegacion'),
    pagina: $('#pagina'), url: $('#url'),
    btnAyuda: $('#btn-ayuda'), btnAyudaTexto: $('#btn-ayuda-texto'),
    tarjeta: $('#tarjeta'), progreso: $('#tarjeta-progreso'), aviso: $('#tarjeta-aviso'),
    texto: $('#tarjeta-texto'), explicacion: $('#tarjeta-explicacion'),
    opciones: $('#tarjeta-opciones'), acciones: $('#tarjeta-acciones'), escuchando: $('#escuchando'),
    escudo: $('#escudo'), escudoBloqueo: $('#escudo-bloqueo'),
    spotlight: $('#spotlight'), metricas: $('#metricas'), ajustes: $('#ajustes'),
    metricasLista: $('#metricas-lista'), vistaIa: $('#vista-ia')
  };

  // Estado del asistente (un solo objeto, se cambia solo con las funciones de abajo)
  const estado = {
    tienda: null, modo: 'inactivo', indicePaso: 0,
    producto: 'zapatillas', pausado: false, escudoActivo: false,
    selectorActual: null, selectorPermitido: null, ultimaEstructura: null,
    vozActiva: true, vibracionActiva: true, ultimoHablado: '', temporizadorMicrofono: null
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
   * HOY (prototipo): usa el mapeador de la app (tiendas.js) para ubicar el
   * elemento del paso. Devuelve el mismo formato que devolvería la IA.
   *
   * VERSIÓN REAL (app Android):
   *  1. Un Servicio de Accesibilidad (AccessibilityService) lee el árbol de
   *     accesibilidad de la app de tienda que está en pantalla (nodos con rol,
   *     texto, etiqueta y posición). Nunca usa capturas de pantalla.
   *  2. Solo se activa en las apps de una LISTA PERMITIDA de tiendas; en
   *     correo, bancos y pagos externos no lee nada.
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

  /* ================= Hoja inferior y spotlight ================= */

  let objetivoResaltado = null;

  function hojaVisible() {
    if (!ui.escudo.hidden) return ui.escudo;
    if (!ui.tarjeta.hidden) return ui.tarjeta;
    return null;
  }

  function seCruzan(a, b) {
    return a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;
  }

  /** Desplaza la app para que el objetivo quede visible encima de la hoja. */
  function desplazarAVista(elemento) {
    const caja = ui.pagina.getBoundingClientRect();
    const hoja = hojaVisible();
    const limite = hoja && !hoja.classList.contains('hoja-arriba') ? hoja.getBoundingClientRect().top : caja.bottom;
    const r = elemento.getBoundingClientRect();
    if (r.top >= caja.top && r.bottom <= limite) return;
    const zona = Math.max(0, limite - caja.top);
    ui.pagina.scrollTop += (r.top - caja.top) - Math.max(0, (zona - r.height) / 2);
  }

  /** Si la hoja tapa el objetivo (p. ej. un botón de la barra de abajo), la hoja sube. */
  function ubicarHoja(elemento) {
    const hoja = hojaVisible();
    if (!hoja) return;
    hoja.classList.remove('hoja-arriba');
    if (!elemento) return actualizarBurbuja();
    desplazarAVista(elemento);
    if (seCruzan(hoja.getBoundingClientRect(), elemento.getBoundingClientRect())) {
      hoja.classList.add('hoja-arriba');
      if (seCruzan(hoja.getBoundingClientRect(), elemento.getBoundingClientRect())) hoja.classList.remove('hoja-arriba');
    }
    actualizarBurbuja();
  }

  function resaltar(selector, opciones) {
    const { variante = 'guia', enfocar = true } = opciones || {};
    const elemento = selector && ui.pagina.querySelector(selector);
    if (!elemento) return ocultarResaltado();
    objetivoResaltado = elemento;
    ui.spotlight.hidden = false;
    ui.spotlight.dataset.objetivo = selector;
    ui.spotlight.classList.toggle('spotlight-alerta', variante === 'alerta');
    ubicarHoja(elemento);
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
    const margen = 6;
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
  }

  /** Alto de la hoja visible → espacio extra al final de la app para poder desplazarse. */
  function medirHoja() {
    const hoja = hojaVisible();
    const alto = hoja ? hoja.getBoundingClientRect().height : 0;
    ui.contenido.style.setProperty('--alto-hoja', `${Math.round(alto)}px`);
  }

  /* ================= Burbuja flotante ================= */

  /**
   * La burbuja se muestra encima de las apps permitidas (tiendas, inicio y,
   * en pausa, el banco). No aparece en Correo. Mientras la hoja guía a la
   * persona, la hoja ES el asistente y la burbuja se oculta para no tapar nada.
   */
  function actualizarBurbuja() {
    const app = estado.tienda;
    const disponible = Boolean(app) && !ui.pantallaApp.hidden && (app.esTienda || app.esInicio || app.esBanco);
    const hoja = hojaVisible();
    const guiandoConHoja = hoja && (estado.modo !== 'inactivo' || hoja === ui.escudo || estado.pausado);
    ui.btnAyuda.hidden = !disponible || Boolean(guiandoConHoja);
    ui.btnAyuda.classList.toggle('btn-ayuda-pausa', estado.pausado);
    ui.btnAyudaTexto.textContent = estado.pausado ? 'EN PAUSA' : 'PEDIR AYUDA';
    ui.btnAyuda.setAttribute('aria-label', estado.pausado ? 'Paso a Paso en pausa' : 'PEDIR AYUDA');
    ui.contenido.classList.toggle('hoja-abajo-abierta', Boolean(hoja) && !hoja.classList.contains('hoja-arriba'));
    medirHoja();
  }

  /* ================= Tarjeta (hoja inferior) ================= */

  function mostrarTarjeta({ texto, aviso = '', progreso = '', conAcciones = true, opciones = [], pausa = false }) {
    ui.tarjeta.hidden = false;
    ui.tarjeta.classList.toggle('tarjeta-pausa', pausa);
    ui.tarjeta.classList.remove('hoja-arriba');
    ui.aviso.hidden = !aviso;
    ui.aviso.textContent = aviso;
    ui.texto.textContent = texto;
    ui.explicacion.hidden = true;
    ui.explicacion.textContent = '';
    ui.progreso.textContent = progreso;
    ui.acciones.hidden = !conAcciones;
    dibujarOpciones(opciones);
    actualizarBurbuja();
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
    const app = estado.tienda;
    if (!app || !(app.esTienda || app.esInicio || app.esBanco)) return;
    if (estado.escudoActivo) return $('#btn-escudo-cerrar').focus();
    if (estado.pausado || esDominioProtegido(app.url())) return pausarPorPrivacidad();
    if (estado.modo === 'guiando') return mostrarPasoActual({ hablarDeNuevo: true });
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
  function pasoSegunPantalla(app) {
    const indice = (id) => GUION.findIndex((p) => p.id === id);
    if (!app.esTienda) return indice('abrirTienda');
    const e = app.estado();
    const mapa = {
      inicio: e.menuAbierto ? indice('escribir') : indice('buscar'),
      resultados: indice('elegirProducto'),
      ficha: e.carrito.length ? indice('irCarrito') : e.talla ? indice('agregar') : indice('elegirTalla'),
      carrito: e.carrito.length ? indice('pagar') : indice('buscar'),
      pago: indice('confirmar')
    };
    return mapa[e.pantalla] !== undefined ? mapa[e.pantalla] : indice('buscar');
  }

  function empezarGuia(producto, aviso) {
    estado.modo = 'guiando';
    estado.producto = producto;
    estado.indicePaso = pasoSegunPantalla(estado.tienda);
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
    mostrarTarjeta({ texto: MENSAJES.exito, progreso: 'Compra terminada', conAcciones: false });
    hablar(MENSAJES.exito);
  }

  /** La app avisa cada vez que cambia algo en pantalla. */
  function alCambiarTienda(accion) {
    const app = estado.tienda;
    const url = app.url();
    ui.url.value = url;
    if (esDominioProtegido(url)) {
      avanzarSiCorresponde(accion);
      return pausarPorPrivacidad();
    }
    const veniaDePausa = estado.pausado;
    estado.pausado = false;
    if (veniaDePausa && estado.modo !== 'guiando') ui.tarjeta.hidden = true;
    actualizarBurbuja();
    if (!app.esTienda && !app.esInicio) return;
    const estructura = analizarPagina();
    const guiando = estado.modo === 'guiando';
    const avanzo = guiando && avanzarSiCorresponde(accion);
    const selectorEstafa = detectarEstafa(estructura);
    if (selectorEstafa && !estado.escudoActivo) return activarEscudo(selectorEstafa);
    if (!guiando) return;
    if (app.esTienda && app.estado().pantalla === 'exito') return finalizarCompra();
    if (avanzo || veniaDePausa) return mostrarPasoActual();
    if (estado.selectorActual && !ui.pagina.querySelector(estado.selectorActual)) {
      // La persona cambió de pantalla (p. ej. cerró el menú o abrió otra app): el guion se reubica sin contar error
      estado.indicePaso = pasoSegunPantalla(app);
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
    vibrar(VIBRACION_ERROR);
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
    if (estado.modo === 'guiando' && !estado.pausado && GUION[estado.indicePaso]) {
      resaltar(estado.selectorActual, { enfocar: false });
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
    actualizarBurbuja();
  }

  /* ================= Privacidad: pausa en banco y pagos externos ================= */

  function pausarPorPrivacidad() {
    estado.pausado = true;
    ocultarResaltado();
    mostrarTarjeta({ texto: MENSAJES.pausa, aviso: 'Paso a Paso está en pausa', progreso: 'En pausa', conAcciones: false, pausa: true });
    hablar(MENSAJES.pausa);
  }

  /* ================= Modo escudo ================= */

  function activarEscudo(selector) {
    estado.escudoActivo = true;
    metricas = { ...metricas, escudoMostrado: true };
    ui.tarjeta.hidden = true;
    ui.escudo.hidden = false;
    ui.escudoBloqueo.hidden = true;
    vibrar(VIBRACION_ESCUDO);
    resaltar(selector, { variante: 'alerta', enfocar: false });
    hablar(`${MENSAJES.escudo} No transfieras fuera de la tienda. No entregues claves. Si dudas, llama a un familiar.`);
    $('#btn-escudo-cerrar').focus();
  }

  function bloquearMensajeFalso(evento) {
    detenerEvento(evento);
    metricas = { ...metricas, cayoEnFalso: true };
    if (!estado.escudoActivo) activarEscudo('[data-falso]');
    vibrar(VIBRACION_ESCUDO);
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
      mostrarPasoActual();
    } else if (estado.modo !== 'inactivo') {
      ui.tarjeta.hidden = false;
    } else {
      actualizarBurbuja();
      ui.btnAyuda.focus();
    }
    actualizarBurbuja();
  }

  /* ================= Apps del teléfono ================= */

  /** Abre una app del teléfono simulado. La guía en curso se reubica sola. */
  function abrirApp(idApp) {
    if (estado.tienda) estado.tienda.destruir();
    Object.assign(estado, { pausado: false, escudoActivo: false, ultimaEstructura: null });
    ui.escudo.hidden = true;
    ui.pagina.scrollTop = 0;
    // Correo no es una tienda: el asistente se cierra. La bienvenida se cierra al abrir cualquier app.
    if (idApp === 'correo' || estado.modo === 'inactivo') cerrarAsistente();
    const app = Tiendas.montar(idApp, ui.pagina, alCambiarTienda, { alAbrirApp });
    estado.tienda = app;
    if (app.esTienda) metricas = { ...metricas, tienda: app.nombre };
    app.iniciar();
    actualizarBurbuja();
  }

  /** Tocar un ícono de la pantalla de inicio. Abrir una tienda completa el paso 1. */
  function alAbrirApp(idApp) {
    const esTienda = idApp === 'tiendafacil' || idApp === 'mercadosur';
    if (estado.modo === 'guiando' && esTienda) avanzarSiCorresponde('abrir-tienda');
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
    // Primer contacto hablado, sin tutorial. Se habla dentro de este toque (autoplay en Android).
    mostrarTarjeta({ texto: MENSAJES.bienvenida, progreso: 'Bienvenida' });
    ui.btnAyuda.focus();
    hablar(MENSAJES.bienvenida);
  }

  /* ================= PWA: funciona sin internet ================= */

  function registrarServiceWorker() {
    const esWeb = window.location.protocol === 'https:' || window.location.protocol === 'http:';
    if (!esWeb || !('serviceWorker' in navigator)) return; // con doble clic (file://) no aplica
    navigator.serviceWorker.register('service-worker.js').catch(() => { /* sigue funcionando sin caché */ });
  }

  /* ================= Conexión de eventos ================= */

  function conectarEventos() {
    $('#inc-enlace').addEventListener('click', abrirEnlaceDelFamiliar);
    $('#inc-empezar').addEventListener('click', terminarIncorporacion);
    ui.btnAyuda.addEventListener('click', alTocarPedirAyuda);
    $('#btn-repetir').addEventListener('click', repetir);
    $('#btn-no-entiendo').addEventListener('click', noEntiendo);
    $('#btn-cerrar').addEventListener('click', cerrarAsistente);
    $('#btn-escudo-cerrar').addEventListener('click', cerrarEscudo);
    $('#btn-inicio').addEventListener('click', volverAlInicio);
    $('#btn-ajustes').addEventListener('click', () => abrirModal(ui.ajustes, '#btn-ajustes-cerrar'));
    $('#btn-ajustes-cerrar').addEventListener('click', () => cerrarModal(ui.ajustes));
    $('#btn-metricas').addEventListener('click', abrirMetricas);
    $('#btn-metricas-cerrar').addEventListener('click', () => cerrarModal(ui.metricas));
    $('#btn-reiniciar').addEventListener('click', reiniciarDemo);
    $('#btn-voz').addEventListener('click', (e) => alternarOpcion(e.currentTarget, 'vozActiva', 'Voz'));
    $('#btn-vibracion').addEventListener('click', (e) => alternarOpcion(e.currentTarget, 'vibracionActiva', 'Vibración'));
    document.querySelectorAll('.btn-texto').forEach((b) => b.addEventListener('click', () => cambiarTamanoTexto(b)));
    ui.pagina.addEventListener('click', alClicEnPagina, true); // fase de captura: antes que la app
    document.addEventListener('keydown', alPresionarTecla);
    window.addEventListener('resize', () => reubicarResaltado());
    if ('ResizeObserver' in window) {
      const observador = new ResizeObserver(medirHoja);
      observador.observe(ui.tarjeta);
      observador.observe(ui.escudo);
    }
  }

  conectarEventos();
  registrarServiceWorker();
  window.requestAnimationFrame(seguirResaltado);
})();
