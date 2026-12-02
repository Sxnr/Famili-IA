'use strict';
/*
 * tiendas.js — Apps ficticias del teléfono simulado: dos tiendas con diseños
 * distintos (+ sus mapeadores), Correo, Banco Ejemplo y la pantalla de inicio.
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
          <button type="button" id="tf-confirmar" class="btn-tf btn-grande" data-accion="confirmar">Confirmar compra</button>
          </div>`,
        exito: () => `<h1 tabindex="-1">¡Compra exitosa!</h1>
          <p>Pedido TF-10293 (ficticio). Llega en 3 días hábiles.</p>`
      };
      return `<div class="tf-cuerpo">${vistas[estado.pantalla]()}</div>`;
    },

    pie() { return '<footer class="tf-pie">TiendaFácil · tienda ficticia</footer>'; },

    destinoConfirmar() { return 'exito'; }
  };

  /* ---------- Tienda 2: MercadoSur ---------- */

  const mercadoSur = {
    id: 'mercadosur',
    nombre: 'MercadoSur',
    dominio: 'mercadosur.cl',
    clase: 'tienda-ms',

    url(estado) {
      if (estado.pantalla === 'pagoExterno') {
        return 'https://pago-externo.cl/pagar?comercio=mercadosur';
      }
      const rutas = {
        inicio: '/',
        resultados: '/s/' + encodeURIComponent(estado.busqueda),
        ficha: '/p/' + estado.productoId,
        carrito: '/mi-carro',
        pago: '/checkout',
        exito: '/gracias'
      };
      return 'https://mercadosur.cl' + rutas[estado.pantalla];
    },

    cabecera(estado) {
      if (estado.pantalla === 'pagoExterno') return '';
      return `<header class="ms-cabecera">
        <button type="button" id="ms-btn-menu" class="ms-btn-menu" data-accion="abrir-busqueda"
          aria-expanded="${estado.menuAbierto}" aria-controls="ms-menu">☰ Menú</button>
        <button type="button" class="ms-logo" data-accion="ir-inicio">MercadoSur</button>
      </header>`;
    },

    menu(estado) {
      if (!estado.menuAbierto) return '';
      return `<aside id="ms-menu" class="ms-menu" aria-label="Menú">
        <h2 class="subtitulo">Buscar</h2>
        <form id="ms-form-busqueda" class="ms-busqueda" role="search" data-formulario="buscar">
          <label for="ms-buscar">¿Qué necesitas?</label>
          <input id="ms-buscar" name="q" type="search" value="${escaparHtml(estado.busqueda)}">
          <button type="submit" class="btn-ms">Buscar</button>
        </form>
        <button type="button" class="ms-cerrar-menu" data-accion="cerrar-menu">Cerrar menú</button>
      </aside>`;
    },

    cuerpo(estado) {
      const p = buscarProducto(estado.productoId);
      if (estado.pantalla === 'pagoExterno') {
        return `<div class="pe-pagina"><h1 tabindex="-1">PagoExterno · pasarela de pago (ficticia)</h1>
          <p>Comercio: MercadoSur</p>
          <p class="total">Monto: <strong>${formatearPrecio(totalCarrito(estado.carrito))}</strong></p>
          <p>Simulado: aquí tu banco te pediría confirmar el pago.</p>
          <button type="button" id="pe-autorizar" class="btn-pe btn-grande" data-accion="pago-externo-listo">Autorizar pago</button></div>`;
      }
      const vistas = {
        inicio: () => `<h1 tabindex="-1">MercadoSur</h1>
          <p>Todo para tu casa. Abre el Menú para buscar.</p>`,
        resultados: () => vistaResultados('ms', estado, 'ms-producto'),
        ficha: () => `<div class="ficha ficha-ms">
            <h1 tabindex="-1">${escaparHtml(p.nombre)}</h1>
            ${dibujarZapatilla(p.color, p.nombre)}
            <p class="precio-grande">${formatearPrecio(p.precio)}</p>
            ${vistaTallas('ms', estado.talla)}
            <button type="button" id="ms-agregar" class="btn-ms btn-grande" data-accion="agregar">Añadir</button>
            ${vistaMensaje(estado)}</div>`,
        carrito: () => `<h1 tabindex="-1">Mi carro</h1>${vistaListaCarrito(estado.carrito)}
          ${estado.carrito.length ? '<button type="button" id="ms-pagar" class="btn-ms btn-grande" data-accion="pagar">Ir a pagar</button>' : ''}`,
        pago: () => `<h1 tabindex="-1">Checkout</h1>
          <div id="ms-revision">
          <form class="form-pago" aria-label="Datos de compra (ficticios)">
            ${vistaCamposPago('ms', { cvv: 'Código de seguridad (CVV)', clave: 'Clave de tu cuenta MercadoSur' })}
          </form>
          <p>El pago se hace en la página segura de PagoExterno.</p>
          <button type="button" id="ms-confirmar" class="btn-ms btn-grande" data-accion="confirmar">Continuar al pago</button>
          </div>`,
        exito: () => `<h1 tabindex="-1">¡Gracias por tu compra!</h1>
          <p>Orden MS-5521 (ficticia). Te avisaremos cuando salga el despacho.</p>`
      };
      return `<div class="ms-cuerpo">${this.menu(estado)}<div class="ms-contenido">${vistas[estado.pantalla]()}</div></div>`;
    },

    pie(estado) {
      if (estado.pantalla === 'pagoExterno') return '';
      const cantidad = estado.carrito.length;
      return `<nav class="ms-barra-inferior" aria-label="Barra inferior">
        <button type="button" data-accion="ir-inicio">Inicio</button>
        <button type="button" id="ms-carrito" data-accion="ir-carrito"
          aria-label="Carrito, ${cantidad} producto${cantidad === 1 ? '' : 's'}">Carrito (${cantidad})</button>
      </nav>`;
    },

    destinoConfirmar() { return 'pagoExterno'; }
  };

  /* ---------- Mapeadores: paso genérico → elemento real ---------- */

  const MAPEADORES = Object.freeze({
    // Pantalla de inicio del teléfono: solo el paso de abrir la tienda
    'inicio.telefono': (pasoId) => ({
      abrirTienda: { selector: '#inicio-tiendas', texto: 'Toca el ícono de una tienda, por ejemplo TiendaFácil.' }
    }[pasoId]),
    'tiendafacil.cl': (pasoId) => ({
      buscar: { selector: '#tf-form-busqueda', texto: 'Toca la caja de búsqueda, arriba al centro.' },
      escribir: { selector: '#tf-form-busqueda', texto: 'Escribe {producto} y luego toca el botón Buscar.' },
      elegirProducto: { selector: '#tf-resultados', texto: 'Toca la zapatilla que más te guste.' },
      elegirTalla: { selector: '#tf-tallas', texto: 'Toca el número de tu talla, por ejemplo 38.' },
      agregar: { selector: '#tf-agregar', permitir: '#tf-tallas', texto: 'Toca el botón morado, Agregar al carrito.' },
      irCarrito: { selector: '#tf-carrito', texto: 'Toca el carrito, arriba a la derecha.' },
      pagar: { selector: '#tf-pagar', texto: 'Toca el botón morado, Pagar.' },
      confirmar: { selector: '#tf-confirmar', permitir: '#tf-revision', texto: 'Revisa tus datos y toca Confirmar compra.' }
    }[pasoId]),
    'mercadosur.cl': (pasoId) => ({
      buscar: { selector: '#ms-btn-menu', texto: 'Toca el botón Menú, arriba a la izquierda.' },
      escribir: { selector: '#ms-form-busqueda', texto: 'Escribe {producto} y luego toca el botón verde Buscar.' },
      elegirProducto: { selector: '#ms-resultados', texto: 'Toca la foto de la zapatilla que te guste.' },
      elegirTalla: { selector: '#ms-tallas', texto: 'Toca el número de tu talla, por ejemplo 38.' },
      agregar: { selector: '#ms-agregar', permitir: '#ms-tallas', texto: 'Toca el botón verde, Añadir.' },
      irCarrito: { selector: '#ms-carrito', texto: 'Toca Carrito, en la barra de abajo.' },
      pagar: { selector: '#ms-pagar', texto: 'Toca el botón verde, Ir a pagar.' },
      confirmar: { selector: '#ms-confirmar', permitir: '#ms-revision', texto: 'Revisa tus datos y toca Continuar al pago.' }
    }[pasoId])
  });

  /* ---------- Motor común de las tiendas ---------- */

  function crearEstadoInicial() {
    return {
      pantalla: 'inicio', busqueda: '', productoId: PRODUCTOS[0].id, talla: null,
      carrito: [], menuAbierto: false, mensaje: '', ofertaVisible: false
    };
  }

  /** Calcula el nuevo estado de la tienda para una acción. Devuelve null si no cambia. */
  function reducir(definicion, estado, accion, datos) {
    switch (accion) {
      case 'abrir-busqueda':
        return definicion.id === 'mercadosur' ? { ...estado, menuAbierto: true } : estado;
      case 'cerrar-menu':
        return { ...estado, menuAbierto: false };
      case 'buscar':
        if (!datos.texto.trim()) return { ...estado, mensaje: 'Escribe lo que buscas.' };
        return { ...estado, pantalla: 'resultados', busqueda: datos.texto.trim(), menuAbierto: false, mensaje: '' };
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
        return { ...estado, pantalla: 'carrito', menuAbierto: false, mensaje: '' };
      case 'ir-inicio':
        return { ...estado, pantalla: 'inicio', menuAbierto: false, mensaje: '' };
      case 'pagar':
        return { ...estado, pantalla: 'pago', ofertaVisible: definicion.id === 'tiendafacil' };
      case 'confirmar':
        return { ...estado, pantalla: definicion.destinoConfirmar(), ofertaVisible: false, carrito: estado.carrito };
      case 'pago-externo-listo':
        return { ...estado, pantalla: 'exito' };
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
      contenedor.innerHTML = definicion.cabecera(estado) + definicion.cuerpo(estado) + definicion.pie(estado);
      foco(contenedor, selectorFoco);
    }

    function aplicar(accion, datos) {
      const anterior = estado;
      const nuevo = reducir(definicion, estado, accion, datos || {});
      if (!nuevo) return;
      estado = nuevo;
      const cambioPantalla = anterior.pantalla !== nuevo.pantalla;
      const abrioMenu = !anterior.menuAbierto && nuevo.menuAbierto;
      if (nuevo !== anterior) {
        dibujar(cambioPantalla ? 'h1' : abrioMenu ? '#ms-buscar' : selectorFocoTrasAccion(accion, datos));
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
      destruir() {
        contenedor.removeEventListener('click', alClic);
        contenedor.removeEventListener('submit', alEnviar);
        contenedor.innerHTML = '';
      }
    };
  }

  /* ---------- Correo (aquí el asistente NO se activa) ---------- */

  function montarCorreo(contenedor, alCambiar) {
    return {
      id: 'correo',
      nombre: 'Correo',
      esTienda: false,
      iniciar() {
        contenedor.className = 'pagina pagina-correo';
        contenedor.innerHTML = `<h1 tabindex="-1">Bandeja de entrada</h1>
          <ul class="correos">
            <li><strong>Junta de vecinos</strong> · Reunión el jueves a las 18:00</li>
            <li><strong>Tu nieta Sofía</strong> · Te mando fotos del paseo</li>
          </ul>`;
        alCambiar(null);
      },
      estado: () => ({ pantalla: 'correo' }),
      url: () => 'https://correo.ejemplo.cl/bandeja',
      cerrarOfertaFalsa() {},
      destruir() { contenedor.innerHTML = ''; }
    };
  }

  /* ---------- Pantalla de inicio del teléfono (lanzador de apps) ---------- */

  const DIBUJOS_APPS = {
    tiendafacil: '<path d="M14 20h36l-4 32H18z" fill="#FFFFFF"/><path d="M24 22v-6a8 8 0 0 1 16 0v6" stroke="#FFFFFF" stroke-width="4" fill="none"/>',
    mercadosur: '<path d="M10 16h8l6 26h24l6-18H22" stroke="#FFFFFF" stroke-width="4" fill="none" stroke-linejoin="round"/><circle cx="27" cy="50" r="4" fill="#FFFFFF"/><circle cx="45" cy="50" r="4" fill="#FFFFFF"/>',
    correo: '<rect x="10" y="18" width="44" height="30" rx="4" fill="#FFFFFF"/><path d="M12 20l20 16 20-16" stroke="#374151" stroke-width="3" fill="none"/>',
    banco: '<path d="M32 10l22 12H10z" fill="#FFFFFF"/><path d="M16 26v18M26 26v18M38 26v18M48 26v18" stroke="#FFFFFF" stroke-width="5"/><rect x="10" y="46" width="44" height="6" fill="#FFFFFF"/>'
  };
  const APPS = [
    { id: 'tiendafacil', nombre: 'TiendaFácil', clase: 'app-tf', grupo: 'tiendas' },
    { id: 'mercadosur', nombre: 'MercadoSur', clase: 'app-ms', grupo: 'tiendas' },
    { id: 'correo', nombre: 'Correo', clase: 'app-correo', grupo: 'otras' },
    { id: 'banco', nombre: 'Banco Ejemplo', clase: 'app-banco', grupo: 'otras' }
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
    const grupo = (g) => APPS.filter((a) => a.grupo === g).map(vistaIconoApp).join('');
    return {
      id: 'inicio', nombre: 'Inicio', esTienda: false, esInicio: true,
      iniciar() {
        contenedor.className = 'pagina pagina-inicio';
        contenedor.innerHTML = `<h1 class="inicio-titulo" tabindex="-1">Tus aplicaciones</h1>
          <div id="inicio-tiendas" class="iconos-apps" role="group" aria-label="Tiendas">${grupo('tiendas')}</div>
          <div class="iconos-apps" role="group" aria-label="Otras aplicaciones">${grupo('otras')}</div>`;
        contenedor.addEventListener('click', alClic);
        alCambiar(null);
      },
      estado: () => ({ pantalla: 'inicio' }),
      url: () => 'https://inicio.telefono/',
      cerrarOfertaFalsa() {},
      destruir() { contenedor.removeEventListener('click', alClic); contenedor.innerHTML = ''; }
    };
  }

  /* ---------- Banco Ejemplo (aquí el asistente se pausa y no mira) ---------- */

  function montarBanco(contenedor, alCambiar) {
    return {
      id: 'banco', nombre: 'Banco Ejemplo', esTienda: false, esBanco: true,
      iniciar() {
        contenedor.className = 'pagina pagina-banco';
        contenedor.innerHTML = `<div class="banco-cabecera">Banco Ejemplo</div>
          <div class="banco-cuerpo"><h1 tabindex="-1">Bienvenida a tu banco (ficticio)</h1>
          <form class="banco-form" aria-label="Ingreso al banco (ficticio)">
            <label for="banco-clave">Clave del banco (no escribas tu clave real)</label>
            <input id="banco-clave" type="password" autocomplete="off">
            <button type="button" class="btn-banco">Ingresar</button>
          </form></div>`;
        alCambiar(null);
      },
      estado: () => ({ pantalla: 'banco' }),
      url: () => 'https://banco-ejemplo.cl/ingreso',
      cerrarOfertaFalsa() {},
      destruir() { contenedor.innerHTML = ''; }
    };
  }

  const DEFINICIONES = { tiendafacil: tiendaFacil, mercadosur: mercadoSur };

  /** Monta una app del teléfono. Llamar a .iniciar() después de guardar la referencia. */
  function montar(idApp, contenedor, alCambiar, opciones) {
    if (idApp === 'inicio') return montarInicio(contenedor, alCambiar, opciones || {});
    if (idApp === 'correo') return montarCorreo(contenedor, alCambiar);
    if (idApp === 'banco') return montarBanco(contenedor, alCambiar);
    return montarTienda(DEFINICIONES[idApp], contenedor, alCambiar);
  }

  window.PasoTiendas = Object.freeze({ montar, MAPEADORES, DATOS_FICTICIOS });
})();
