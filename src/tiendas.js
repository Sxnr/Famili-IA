'use strict';
/*
 * tiendas.js — Apps ficticias del teléfono simulado: la tienda TiendaFácil
 * (+ su mapeador), su pasarela de pago ficticia y la pantalla de inicio.
 * Para sumar otra tienda basta con escribir su mapeador: ver futuro/mercadosur.js.
 *
 * Las tiendas funcionan solas, sin el asistente (para comparar).
 * El asistente solo se entera de lo que pasa mediante el aviso alCambiar.
 *
 * MAPEADORES: por dominio, dicen dónde está el elemento de cada paso
 * genérico del guion y cómo nombrarlo en ESA tienda.
 */
(function () {
  const PRODUCTOS = Object.freeze([
    { id: 'zapatilla-azul', nombre: 'Zapatilla Caminar Azul', precio: 34990, color: '#2563EB' },
    { id: 'zapatilla-roja', nombre: 'Zapatilla Liviana Roja', precio: 29990, color: '#DC2626' },
    { id: 'zapatilla-gris', nombre: 'Zapatilla con Velcro Gris', precio: 39990, color: '#6B7280' }
  ]);
  const TALLAS = Object.freeze([36, 37, 38, 39, 40, 41]);

  // Datos de pago 100% ficticios (números de prueba, no reales)
  const DATOS_FICTICIOS = Object.freeze({
    nombre: 'Rosa Ficticia',
    direccion: 'Calle Inventada 123, Santiago',
    tarjeta: '4111 1111 1111 1111',
    cvv: '123',
    rut: '11.111.111-1',
    clave: 'ficticia123'
  });

  /* ---------- Utilidades ---------- */

  function escaparHtml(texto) {
    return String(texto).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function formatearPrecio(monto) {
    return '$' + monto.toLocaleString('es-CL');
  }

  function buscarProducto(id) {
    return PRODUCTOS.find((p) => p.id === id) || PRODUCTOS[0];
  }

  function buscarProductos(texto) {
    const normalizado = texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return normalizado.includes('zapat') ? PRODUCTOS : [];
  }

  function totalCarrito(carrito) {
    return carrito.reduce((suma, item) => suma + buscarProducto(item.productoId).precio, 0);
  }

  /** Dibujo simple de zapatilla en SVG (decorativo dentro de botones). */
  function dibujarZapatilla(color, etiqueta) {
    const accesible = etiqueta
      ? `role="img" aria-label="${escaparHtml(etiqueta)}"`
      : 'aria-hidden="true"';
    return `<svg class="img-zapatilla" viewBox="0 0 120 70" ${accesible} focusable="false">
      <path d="M8 50 C8 32 28 30 42 20 L60 22 C66 34 84 38 104 42 C116 45 115 58 108 60 L12 60 C8 60 8 56 8 50Z" fill="${color}"/>
      <rect x="6" y="58" width="108" height="8" rx="4" fill="#1F1F1F"/>
      <path d="M46 27 L54 37 M53 25 L61 35 M60 24 L67 33" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
  }

  function vistaTallas(prefijo, tallaElegida) {
    const botones = TALLAS.map((t) => `
      <button type="button" class="talla" data-accion="talla" data-talla="${t}"
        aria-pressed="${t === tallaElegida}">${t}</button>`).join('');
    return `<div id="${prefijo}-tallas" class="tallas" role="group" aria-labelledby="${prefijo}-tallas-titulo">
      <h2 id="${prefijo}-tallas-titulo" class="subtitulo">Elige tu talla</h2>
      <div class="tallas-botones">${botones}</div>
    </div>`;
  }

  function vistaCamposPago(prefijo, etiquetas) {
    const d = DATOS_FICTICIOS;
    const campo = (id, etiqueta, valor, tipo, autocompletar) => `
      <div class="campo">
        <label for="${prefijo}-${id}">${etiqueta}</label>
        <input id="${prefijo}-${id}" type="${tipo}" value="${escaparHtml(valor)}" autocomplete="${autocompletar}">
      </div>`;
    return [
      campo('nombre', 'Nombre', d.nombre, 'text', 'name'),
      campo('direccion', 'Dirección de despacho', d.direccion, 'text', 'street-address'),
      campo('tarjeta', 'Número de tarjeta', d.tarjeta, 'text', 'cc-number'),
      campo('cvv', etiquetas.cvv, d.cvv, 'text', 'cc-csc'),
      campo('rut', 'RUT', d.rut, 'text', 'off'),
      campo('clave', etiquetas.clave, d.clave, 'password', 'current-password')
    ].join('');
  }

  function vistaListaCarrito(carrito) {
    if (carrito.length === 0) return '<p>Tu carrito está vacío.</p>';
    const filas = carrito.map((item) => {
      const p = buscarProducto(item.productoId);
      return `<li class="item-carrito">${dibujarZapatilla(p.color)}
        <span>${escaparHtml(p.nombre)}, talla ${item.talla}</span>
        <strong>${formatearPrecio(p.precio)}</strong></li>`;
    }).join('');
    return `<ul class="lista-carrito">${filas}</ul>
      <p class="total">Total: <strong>${formatearPrecio(totalCarrito(carrito))}</strong></p>`;
  }

  function vistaResultados(prefijo, estado, claseTarjeta) {
    const productos = buscarProductos(estado.busqueda);
    if (productos.length === 0) {
      return `<h1 tabindex="-1">Sin resultados</h1>
        <p>No encontramos productos para «${escaparHtml(estado.busqueda)}».</p>`;
    }
    const tarjetas = productos.map((p) => `
      <li><button type="button" class="${claseTarjeta}" data-accion="producto" data-id="${p.id}">
        ${dibujarZapatilla(p.color)}
        <span class="nombre-producto">${escaparHtml(p.nombre)}</span>
        <span class="precio">${formatearPrecio(p.precio)}</span>
      </button></li>`).join('');
    return `<h1 tabindex="-1">Resultados para «${escaparHtml(estado.busqueda)}»</h1>
      <ul id="${prefijo}-resultados" class="resultados">${tarjetas}</ul>`;
  }

  function vistaMensaje(estado) {
    return `<p class="mensaje-tienda" role="status">${estado.mensaje ? escaparHtml(estado.mensaje) : ''}</p>`;
  }

  /* ---------- Tienda 1: TiendaFácil ---------- */

  const tiendaFacil = {
    id: 'tiendafacil',
    nombre: 'TiendaFácil',
    dominio: 'tiendafacil.cl',
    clase: 'tienda-tf',

    url(estado) {
      // La pasarela es OTRO sitio (de pago): ahí el asistente se pausa y no mira
      if (estado.pantalla === 'pasarela') return 'https://pasarela-ficticia.cl/pagar?comercio=tiendafacil';
      const rutas = {
        inicio: '/',
        resultados: '/buscar?q=' + encodeURIComponent(estado.busqueda),
        ficha: '/producto/' + estado.productoId,
        carrito: '/carrito',
        pago: '/pago',
        exito: '/compra-exitosa'
      };
      return 'https://tiendafacil.cl' + rutas[estado.pantalla];
    },

    cabecera(estado) {
      if (estado.pantalla === 'pasarela') return '';
      const cantidad = estado.carrito.length;
      return `<header class="tf-cabecera">
        <button type="button" class="tf-logo" data-accion="ir-inicio">TiendaFácil</button>
        <form id="tf-form-busqueda" class="tf-busqueda" role="search" data-formulario="buscar">
          <label for="tf-buscar" class="sr-only">Buscar productos</label>
          <input id="tf-buscar" name="q" type="search" placeholder="¿Qué buscas?"
            data-accion="abrir-busqueda" value="${escaparHtml(estado.busqueda)}">
          <button type="submit" class="btn-tf">Buscar</button>
        </form>
        <button type="button" id="tf-carrito" class="tf-carrito" data-accion="ir-carrito"
          aria-label="Carrito, ${cantidad} producto${cantidad === 1 ? '' : 's'}">
          <span aria-hidden="true">🛒</span> Carrito <span class="contador">${cantidad}</span>
        </button>
      </header>`;
    },

    cuerpo(estado) {
      const p = buscarProducto(estado.productoId);
      const vistas = {
        inicio: () => `<h1 tabindex="-1">Bienvenida a TiendaFácil</h1>
          <div class="tf-banner"><p>Ofertas de la semana en calzado cómodo.</p>
          <p>Usa el buscador de arriba para encontrar productos.</p></div>`,
        resultados: () => vistaResultados('tf', estado, 'tf-producto'),
        ficha: () => `<div class="ficha">
            ${dibujarZapatilla(p.color, p.nombre)}
            <div><h1 tabindex="-1">${escaparHtml(p.nombre)}</h1>
            <p class="precio-grande">${formatearPrecio(p.precio)}</p>
            ${vistaTallas('tf', estado.talla)}
            <button type="button" id="tf-agregar" class="btn-tf btn-grande" data-accion="agregar">Agregar al carrito</button>
            ${vistaMensaje(estado)}</div></div>`,
        carrito: () => `<h1 tabindex="-1">Tu carrito</h1>${vistaListaCarrito(estado.carrito)}
          ${estado.carrito.length ? '<button type="button" id="tf-pagar" class="btn-tf btn-grande" data-accion="pagar">Pagar</button>' : ''}`,
        pago: () => `<h1 tabindex="-1">Pago</h1>
          ${estado.ofertaVisible ? `<div id="tf-oferta" class="oferta-falsa" role="dialog" aria-label="Mensaje emergente" data-falso="true">
            <p class="oferta-titulo">¡OFERTA!</p>
            <p>Paga por transferencia a esta cuenta y te hacemos 50% de descuento</p>
            <p>Cuenta 000-000-000 (ficticia)</p>
            <button type="button" class="btn-oferta">Transferir ahora</button></div>` : ''}
          <div id="tf-revision">
          <form class="form-pago" aria-label="Datos de pago (ficticios)">
            ${vistaCamposPago('tf', { cvv: 'CVV', clave: 'Contraseña de tu cuenta' })}
          </form>
          <p class="total">Total: <strong>${formatearPrecio(totalCarrito(estado.carrito))}</strong></p>
          ${estado.pagado
            ? `<p class="pago-ok" role="status">✓ Tu banco autorizó el pago.</p>
               <button type="button" id="tf-confirmar" class="btn-tf btn-grande" data-accion="confirmar">Confirmar compra</button>`
            : '<button type="button" id="tf-pagar-banco" class="btn-tf btn-grande" data-accion="pagar-banco">Pagar con mi banco</button>'}
          </div>`,
        pasarela: () => `<div class="pe-pagina"><h1 tabindex="-1">Pasarela de pago (ficticia)</h1>
          <p>Comercio: TiendaFácil</p>
          <p class="total">Monto: <strong>${formatearPrecio(totalCarrito(estado.carrito))}</strong></p>
          <p>Simulado: aquí tu banco te pediría confirmar el pago.</p>
          <button type="button" id="pe-autorizar" class="btn-pe btn-grande" data-accion="pago-externo-listo">Autorizar pago y volver a la tienda</button></div>`,
        exito: () => `<h1 tabindex="-1">¡Compra exitosa!</h1>
          <p>Pedido TF-10293 (ficticio). Llega en 3 días hábiles.</p>`
      };
      return `<div class="tf-cuerpo">${vistas[estado.pantalla]()}</div>`;
    },

    pie(estado) { return estado.pantalla === 'pasarela' ? '' : '<footer class="tf-pie">TiendaFácil · tienda ficticia</footer>'; }
  };

  /* ---------- Mapeadores: paso genérico → elemento real ---------- */

  const MAPEADORES = Object.freeze({
    // Pantalla de inicio del teléfono: solo el paso de abrir la tienda
    'inicio.telefono': (pasoId) => ({
      abrirTienda: { selector: '#app-tiendafacil', texto: 'Toca el ícono de TiendaFácil.' }
    }[pasoId]),
    'tiendafacil.cl': (pasoId) => ({
      buscar: { selector: '#tf-form-busqueda', texto: 'Toca la caja de búsqueda, arriba al centro.' },
      escribir: { selector: '#tf-form-busqueda', texto: 'Escribe {producto} y luego toca el botón Buscar.' },
      elegirProducto: { selector: '#tf-resultados', texto: 'Toca la zapatilla que más te guste.' },
      elegirTalla: { selector: '#tf-tallas', texto: 'Toca el número de tu talla, por ejemplo 38.' },
      agregar: { selector: '#tf-agregar', permitir: '#tf-tallas', texto: 'Toca el botón morado, Agregar al carrito.' },
      irCarrito: { selector: '#tf-carrito', texto: 'Toca el carrito, arriba a la derecha.' },
      pagar: { selector: '#tf-pagar', texto: 'Toca el botón morado, Pagar.' },
      pagarBanco: { selector: '#tf-pagar-banco', permitir: '#tf-revision', texto: 'Toca el botón morado, Pagar con mi banco.' },
      confirmar: { selector: '#tf-confirmar', permitir: '#tf-revision', texto: 'Revisa tus datos y toca Confirmar compra.' }
    }[pasoId])
  });

  /** Página "caída" (simula un error de la tienda) con un botón de recargar: la flechita redonda. */
  function vistaPaginaCaida() {
    return `<div class="pagina-caida"><h1 tabindex="-1">Esta página no se pudo mostrar</h1>
      <p>La tienda no respondió.</p>
      <button type="button" id="tf-recargar" class="btn-recargar" data-accion="recargar">
        <span class="flecha-recargar" aria-hidden="true">⟳</span> Recargar</button></div>`;
  }

  /* ---------- Motor común de las tiendas ---------- */

  function crearEstadoInicial() {
    return {
      pantalla: 'inicio', busqueda: '', productoId: PRODUCTOS[0].id, talla: null,
      carrito: [], mensaje: '', ofertaVisible: false, pagado: false, caida: false
    };
  }

  /** Calcula el nuevo estado de la tienda para una acción. Devuelve null si no cambia. */
  function reducir(definicion, estado, accion, datos) {
    switch (accion) {
      case 'abrir-busqueda':
        return estado; // tocar la caja de búsqueda no cambia la pantalla
      case 'recargar':
        return { ...estado, caida: false }; // la página vuelve a cargar donde estaba
      case 'buscar':
        if (!datos.texto.trim()) return { ...estado, mensaje: 'Escribe lo que buscas.' };
        return { ...estado, pantalla: 'resultados', busqueda: datos.texto.trim(), mensaje: '' };
      case 'producto':
        return { ...estado, pantalla: 'ficha', productoId: datos.id, talla: null, mensaje: '' };
      case 'talla':
        return { ...estado, talla: Number(datos.talla), mensaje: '' };
      case 'agregar':
        if (!estado.talla) return { ...estado, mensaje: 'Primero elige tu talla.' };
        return {
          ...estado,
          carrito: [...estado.carrito, { productoId: estado.productoId, talla: estado.talla }],
          mensaje: 'Listo, quedó en el carrito.'
        };
      case 'ir-carrito':
        return { ...estado, pantalla: 'carrito', mensaje: '' };
      case 'ir-inicio':
        return { ...estado, pantalla: 'inicio', mensaje: '' };
      case 'pagar':
        return { ...estado, pantalla: 'pago', ofertaVisible: !estado.pagado };
      case 'pagar-banco':
        return { ...estado, pantalla: 'pasarela', ofertaVisible: false };
      case 'pago-externo-listo':
        return { ...estado, pantalla: 'pago', pagado: true, ofertaVisible: false };
      case 'confirmar':
        return estado.pagado ? { ...estado, pantalla: 'exito' } : null;
      default:
        return null;
    }
  }

  /** Indica si la acción realmente ocurrió (para avisar al asistente). */
  function accionCompletada(accion, anterior, nuevo) {
    if (accion === 'buscar') return nuevo.pantalla === 'resultados' && buscarProductos(nuevo.busqueda).length > 0;
    if (accion === 'agregar') return nuevo.carrito.length > anterior.carrito.length;
    return true;
  }

  function foco(contenedor, selector) {
    const elemento = selector && contenedor.querySelector(selector);
    if (elemento) elemento.focus();
  }

  function montarTienda(definicion, contenedor, alCambiar) {
    let estado = crearEstadoInicial();

    function dibujar(selectorFoco) {
      contenedor.className = `pagina ${definicion.clase}`;
      contenedor.innerHTML = estado.caida
        ? vistaPaginaCaida()
        : definicion.cabecera(estado) + definicion.cuerpo(estado) + definicion.pie(estado);
      foco(contenedor, selectorFoco);
    }

    function aplicar(accion, datos) {
      const anterior = estado;
      const nuevo = reducir(definicion, estado, accion, datos || {});
      if (!nuevo) return;
      estado = nuevo;
      const cambioPantalla = anterior.pantalla !== nuevo.pantalla;
      if (nuevo !== anterior) {
        dibujar(cambioPantalla ? 'h1' : selectorFocoTrasAccion(accion, datos));
      }
      alCambiar(accionCompletada(accion, anterior, nuevo) ? accion : null);
    }

    function selectorFocoTrasAccion(accion, datos) {
      if (accion === 'talla') return `[data-talla="${Number(datos.talla)}"]`;
      if (accion === 'agregar') return '[data-accion="agregar"]';
      return null;
    }

    function alClic(evento) {
      const objetivo = evento.target.closest('[data-accion]');
      if (!objetivo || !contenedor.contains(objetivo)) return;
      aplicar(objetivo.dataset.accion, { id: objetivo.dataset.id, talla: objetivo.dataset.talla });
    }

    function alEnviar(evento) {
      evento.preventDefault(); // ningún formulario de la tienda navega de verdad
      const formulario = evento.target.closest('[data-formulario="buscar"]');
      if (!formulario) return;
      aplicar('buscar', { texto: formulario.elements.q.value });
    }

    return {
      id: definicion.id,
      nombre: definicion.nombre,
      esTienda: true,
      iniciar() {
        contenedor.addEventListener('click', alClic);
        contenedor.addEventListener('submit', alEnviar);
        dibujar(null);
        alCambiar(null);
      },
      estado: () => estado,
      url: () => definicion.url(estado),
      cerrarOfertaFalsa() {
        estado = { ...estado, ofertaVisible: false };
        dibujar(null);
      },
      /** Solo para la demo de errores: la página "se queda pegada". */
      simularCaida() {
        estado = { ...estado, caida: true };
        dibujar('h1');
        alCambiar('caida');
      },
      destruir() {
        contenedor.removeEventListener('click', alClic);
        contenedor.removeEventListener('submit', alEnviar);
        contenedor.innerHTML = '';
      }
    };
  }

  /* ---------- Pantalla de inicio del teléfono (lanzador de apps) ---------- */

  const DIBUJOS_APPS = {
    pasoapaso: '<g fill="#FFFFFF"><rect x="17" y="28" width="32" height="26" rx="10"/><rect x="17" y="12" width="7" height="24" rx="3.5"/><rect x="25.5" y="8" width="7" height="26" rx="3.5"/><rect x="34" y="10" width="7" height="24" rx="3.5"/><rect x="42" y="16" width="7" height="20" rx="3.5"/><rect x="6" y="30" width="7" height="20" rx="3.5" transform="rotate(-35 9.5 40)"/></g>',
    tiendafacil: '<path d="M14 20h36l-4 32H18z" fill="#FFFFFF"/><path d="M24 22v-6a8 8 0 0 1 16 0v6" stroke="#FFFFFF" stroke-width="4" fill="none"/>',
    real: '<rect x="18" y="6" width="28" height="52" rx="5" fill="none" stroke="#FFFFFF" stroke-width="4"/><rect x="24" y="14" width="16" height="30" fill="#FFFFFF"/><circle cx="32" cy="51" r="2.5" fill="#FFFFFF"/>'
  };
  const APPS = [
    { id: 'pasoapaso', nombre: 'Pedir ayuda', clase: 'app-pap' },
    { id: 'tiendafacil', nombre: 'TiendaFácil', clase: 'app-tf' },
    { id: 'real', nombre: 'Tienda real (prueba)', clase: 'app-real' }
  ];

  function vistaIconoApp(app) {
    return `<button type="button" id="app-${app.id}" class="icono-app" data-abrir-app="${app.id}">
      <svg class="icono-app-dibujo ${app.clase}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${DIBUJOS_APPS[app.id]}</svg>
      <span>${app.nombre}</span></button>`;
  }

  function montarInicio(contenedor, alCambiar, opciones) {
    function alClic(evento) {
      const icono = evento.target.closest('[data-abrir-app]');
      if (icono && opciones.alAbrirApp) opciones.alAbrirApp(icono.dataset.abrirApp);
    }
    const iconos = APPS.map(vistaIconoApp).join('');
    return {
      id: 'inicio', nombre: 'Inicio', esTienda: false, esInicio: true,
      iniciar() {
        contenedor.className = 'pagina pagina-inicio';
        contenedor.innerHTML = `<h1 class="inicio-titulo" tabindex="-1">Tus aplicaciones</h1>
          <div id="inicio-apps" class="iconos-apps" role="group" aria-label="Aplicaciones">${iconos}</div>`;
        contenedor.addEventListener('click', alClic);
        alCambiar(null);
      },
      estado: () => ({ pantalla: 'inicio' }),
      url: () => 'https://inicio.telefono/',
      cerrarOfertaFalsa() {},
      simularCaida() {},
      destruir() { contenedor.removeEventListener('click', alClic); contenedor.innerHTML = ''; }
    };
  }

  /* ---------- Modo "Tienda real (prueba)": capturas de una app de tienda real ---------- */
  // Capturas reales de Mercado Libre (datos personales ya difuminados) en capturas-reales/.
  // La 06 es el pago: se trata como zona protegida, así que AYUDA nunca la envía a la IA.
  const CAPTURAS_REALES = Object.freeze([
    '01-inicio', '02-resultados', '03-producto', '04-talla', '05-carrito', '06-pago'
  ]);

  /**
   * Modo "Tienda real (prueba)" a pantalla completa: la captura ocupa toda la pantalla
   * (encaja por ancho, recorta abajo; nunca bandas). La imagen NUNCA cambia de tamaño:
   * burbuja, resaltado y botón van en una capa encima. Las cajas 0-1 se convierten a
   * píxeles con la geometría real de la imagen dibujada (escala + desplazamiento).
   */
  function montarTiendaReal(contenedor, alCambiar) {
    let indice = 0;
    let caja = null;
    let observador = null;
    const sesion = `${Date.now()}-${Math.random()}`; // las entradas de historial de otra visita no cuentan
    let recorteEnviado = null; // parte de la imagen que se envió a la IA (para ubicar su caja)
    const precargadas = CAPTURAS_REALES.map((nombre) => { // sin transición visible al avanzar
      const imagen = new Image();
      imagen.src = `capturas-reales/${nombre}.jpg`;
      return imagen;
    });

    function dibujar() {
      const nombre = CAPTURAS_REALES[indice];
      contenedor.className = 'pagina tienda-real';
      contenedor.innerHTML = `<div class="real-pantalla" data-toque-real="true">
          <img id="real-imagen" class="real-imagen" src="${precargadas[indice].src}" decoding="sync"
            alt="Captura real de Mercado Libre ${indice + 1} de ${CAPTURAS_REALES.length} (${nombre.slice(3)}), usada para prueba, con datos personales ocultos">
          <button type="button" id="real-zona" class="real-zona" data-accion="siguiente" aria-label="Tocar aquí" hidden></button>
        </div>`;
      const imagen = contenedor.querySelector('#real-imagen');
      if (!imagen.complete) imagen.addEventListener('load', posicionarZona, { once: true });
    }

    /** Caja de la imagen DIBUJADA (object-fit: cover, arriba al centro) relativa al contenedor. */
    function geometria() {
      const imagen = contenedor.querySelector('#real-imagen');
      const marco = imagen.getBoundingClientRect();
      const anchoNatural = imagen.naturalWidth || 1080;
      const altoNatural = imagen.naturalHeight || 2340;
      const escala = Math.max(marco.width / anchoNatural, marco.height / altoNatural);
      const ancho = anchoNatural * escala;
      return { x: (marco.width - ancho) / 2, y: 0, ancho, alto: altoNatural * escala, marco };
    }

    /** Parte de la imagen que se VE (en proporciones 0-1 de la imagen completa): lo que se envía a la IA. */
    function visible() {
      const g = geometria();
      const x = Math.max(0, -g.x) / g.ancho;
      const ancho = Math.min(1, g.marco.width / g.ancho);
      const alto = Math.min(1, g.marco.height / g.alto);
      return { x, y: 0, ancho, alto };
    }

    /** Pone la zona tocable sobre la caja, en píxeles exactos (se recalcula al girar o redimensionar). */
    function posicionarZona() {
      const zona = contenedor.querySelector('#real-zona');
      if (!zona || !caja) return;
      const g = geometria();
      const ancho = Math.min(caja.ancho * g.ancho, g.marco.width);
      const alto = Math.min(caja.alto * g.alto, g.marco.height);
      // Siempre dentro de lo visible: en pantallas bajas la parte de abajo de la captura queda recortada
      const left = Math.min(Math.max(g.x + caja.x * g.ancho, 0), g.marco.width - ancho);
      const top = Math.min(Math.max(g.y + caja.y * g.alto, 0), g.marco.height - alto);
      Object.assign(zona.style, { left: `${left}px`, top: `${top}px`, width: `${ancho}px`, height: `${alto}px` });
    }

    function irA(nuevoIndice, desdeHistorial) {
      if (nuevoIndice < 0 || nuevoIndice >= CAPTURAS_REALES.length || nuevoIndice === indice) return;
      indice = nuevoIndice;
      caja = null;
      dibujar();
      // El botón "atrás" de Android vuelve a la captura anterior
      if (!desdeHistorial && window.history && window.history.pushState) window.history.pushState({ capturaReal: indice, sesion }, '');
      alCambiar('siguiente');
    }

    function alClic(evento) {
      if (evento.target.closest('#real-zona')) irA(indice + 1, false); // simula navegar la app real
    }

    return {
      id: 'real', nombre: 'Tienda real (prueba)', esTienda: true, esCapturaReal: true,
      iniciar() {
        contenedor.addEventListener('click', alClic);
        dibujar();
        // Entrada propia en el historial: "atrás" en la primera captura vuelve al inicio del teléfono
        if (window.history && window.history.pushState) window.history.pushState({ capturaReal: 0, sesion }, '');
        if ('ResizeObserver' in window) {
          observador = new ResizeObserver(posicionarZona);
          observador.observe(contenedor);
        }
        alCambiar(null);
      },
      estado: () => ({ pantalla: CAPTURAS_REALES[indice], indice, caja }),
      url: () => (indice === CAPTURAS_REALES.length - 1
        ? 'https://pasarela-ficticia.cl/real/06-pago' // pago: zona protegida, no se mira
        : `https://tienda-real.prueba/${CAPTURAS_REALES[indice]}`),
      archivoActual: () => `${CAPTURAS_REALES[indice]}.jpg`,
      /** "Mover por mí": simula bajar la pantalla pasando a la siguiente captura. */
      avanzar() { irA(indice + 1, false); },
      /** Desde el historial (botón atrás): ir a una captura concreta. */
      irACaptura(nuevoIndice) { irA(nuevoIndice, true); },
      indiceActual: () => indice,
      sesion,
      /** Hace tocable (y visible) la zona donde hay que tocar, en proporciones 0-1 de la imagen. */
      mostrarZona(nuevaCaja) {
        caja = nuevaCaja;
        const zona = contenedor.querySelector('#real-zona');
        zona.hidden = false;
        posicionarZona();
        return zona;
      },
      reposicionar: posicionarZona,
      /** Pasa una caja relativa a la imagen ENVIADA (lo visible) a proporciones de la imagen completa. */
      cajaDesdeCaptura(c) {
        const v = recorteEnviado || { x: 0, y: 0, ancho: 1, alto: 1 };
        return { x: v.x + c.x * v.ancho, y: v.y + c.y * v.alto, ancho: c.ancho * v.ancho, alto: c.alto * v.alto };
      },
      /** JPEG (máx. 720px, calidad 0.7) de la captura en pantalla, solo en memoria. null si no se puede. */
      async capturaEnBase64() {
        if (indice === CAPTURAS_REALES.length - 1) return null; // la captura del pago nunca sale del teléfono
        const imagen = contenedor.querySelector('#real-imagen');
        await imagen.decode();
        // Solo lo que la persona ve (la parte recortada abajo no se envía): la caja de la IA queda en esa parte
        const v = visible();
        recorteEnviado = v;
        const sx = v.x * imagen.naturalWidth;
        const sAncho = v.ancho * imagen.naturalWidth;
        const sAlto = v.alto * imagen.naturalHeight;
        let lienzo = document.createElement('canvas');
        const escala = Math.min(1, 720 / sAncho);
        lienzo.width = Math.round(sAncho * escala);
        lienzo.height = Math.round(sAlto * escala);
        const contexto = lienzo.getContext('2d');
        contexto.fillStyle = '#FFFFFF';
        contexto.fillRect(0, 0, lienzo.width, lienzo.height);
        contexto.drawImage(imagen, sx, 0, sAncho, sAlto, 0, 0, lienzo.width, lienzo.height);
        try {
          return lienzo.toDataURL('image/jpeg', 0.7).split(',')[1];
        } finally {
          contexto.clearRect(0, 0, lienzo.width, lienzo.height);
          lienzo.width = 0;
          lienzo.height = 0;
          lienzo = null;
        }
      },
      cerrarOfertaFalsa() {},
      simularCaida() {},
      destruir() {
        contenedor.removeEventListener('click', alClic);
        if (observador) observador.disconnect();
        contenedor.innerHTML = '';
      }
    };
  }

  const DEFINICIONES = { tiendafacil: tiendaFacil }; // otra tienda: ver futuro/mercadosur.js

  /** Monta una app del teléfono. Llamar a .iniciar() después de guardar la referencia. */
  function montar(idApp, contenedor, alCambiar, opciones) {
    if (idApp === 'inicio') return montarInicio(contenedor, alCambiar, opciones || {});
    if (idApp === 'real') return montarTiendaReal(contenedor, alCambiar);
    return montarTienda(DEFINICIONES[idApp], contenedor, alCambiar);
  }

  window.PasoTiendas = Object.freeze({ montar, MAPEADORES, DATOS_FICTICIOS });
})();
