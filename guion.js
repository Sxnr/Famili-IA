'use strict';
/*
 * guion.js — Pasos GENÉRICOS de una compra online.
 *
 * Estos pasos no saben nada de ninguna tienda. Cada tienda tiene un
 * "mapeador" (en tiendas.js) que dice dónde está el elemento de cada paso
 * y cómo nombrarlo. Así el mismo guion sirve para cualquier tienda.
 *
 * Cada paso tiene:
 *   id               identificador estable del paso
 *   texto            instrucción genérica (una frase, máximo 15 palabras)
 *   explicacion      otra forma de decirlo, más simple ("No entiendo")
 *   accionEsperada   acción de la tienda que completa el paso
 */
(function () {
  const GUION = Object.freeze([
    {
      id: 'abrirTienda',
      texto: 'Toca el ícono de la tienda donde quieres comprar.',
      explicacion: 'En la pantalla del teléfono hay dibujos con nombres. Toca TiendaFácil o MercadoSur.',
      accionEsperada: 'abrir-tienda'
    },
    {
      id: 'buscar',
      texto: 'Busca el lugar para escribir lo que quieres comprar.',
      explicacion: 'Es una caja blanca. Ahí se escribe el nombre de lo que buscas.',
      accionEsperada: 'abrir-busqueda'
    },
    {
      id: 'escribir',
      texto: 'Escribe {producto} y luego toca el botón Buscar.',
      explicacion: 'Con el teclado, escribe la palabra {producto}. Después toca Buscar.',
      accionEsperada: 'buscar'
    },
    {
      id: 'elegirProducto',
      texto: 'Toca la zapatilla que más te guste.',
      explicacion: 'Mira las fotos. Toca una, la que prefieras. No se compra todavía.',
      accionEsperada: 'producto'
    },
    {
      id: 'elegirTalla',
      texto: 'Toca el número de tu talla, por ejemplo 38.',
      explicacion: 'La talla es el número de tu zapato. Toca ese número.',
      accionEsperada: 'talla'
    },
    {
      id: 'agregar',
      texto: 'Toca el botón para agregar al carrito.',
      explicacion: 'El carrito es como el canasto del supermercado. Aún no pagas.',
      accionEsperada: 'agregar'
    },
    {
      id: 'irCarrito',
      texto: 'Toca el carrito para ver tu compra.',
      explicacion: 'Ahí ves lo que elegiste antes de pagar.',
      accionEsperada: 'ir-carrito'
    },
    {
      id: 'pagar',
      texto: 'Toca el botón para pagar.',
      explicacion: 'Vas a revisar tus datos. Todavía no se cobra nada.',
      accionEsperada: 'pagar'
    },
    {
      id: 'pagarBanco',
      texto: 'Paga en la página segura de tu banco.',
      explicacion: 'Te llevo a la página de tu banco. Ahí yo no miro, para cuidar tu clave.',
      accionEsperada: 'pagar-banco'
    },
    {
      id: 'confirmar',
      texto: 'Revisa tus datos y toca el botón para confirmar.',
      explicacion: 'Si tu nombre y dirección están bien, toca el botón para terminar.',
      accionEsperada: 'confirmar'
    }
  ]);

  /** Reemplaza {producto} por lo que la persona quiere comprar. */
  function completarTexto(texto, producto) {
    return texto.split('{producto}').join(producto);
  }

  window.PasoGuion = Object.freeze({ GUION, completarTexto });
})();
