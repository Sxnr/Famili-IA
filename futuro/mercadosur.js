'use strict';
/*
 * futuro/mercadosur.js — Ejemplo de cómo se agrega una segunda tienda: solo se escribe su mapeador.
 *
 * NO se carga en la demo (el MVP usa solo TiendaFácil). El guion genérico
 * (guion.js) no cambia: para sumar una tienda basta con decir, para cada paso
 * genérico, qué elemento de ESA tienda lo resuelve y cómo nombrarlo.
 * En la versión real, la IA ubica estos elementos leyendo el árbol de
 * accesibilidad; el mapeador sirve como "pista" y para las pruebas.
 *
 * Para activarla: dibujar la app de MercadoSur (como tiendaFacil en tiendas.js),
 * cargar este archivo después de tiendas.js y registrar
 * PasoTiendasFuturo.MAPEADOR en MAPEADORES['mercadosur.cl'].
 */
(function () {
  // Mapeador de MercadoSur: paso genérico → elemento real y texto adaptado al botón
  const MAPEADOR = (pasoId) => ({

      buscar: { selector: '#ms-btn-menu', texto: 'Toca el botón Menú, arriba a la izquierda.' },
      escribir: { selector: '#ms-form-busqueda', texto: 'Escribe {producto} y luego toca el botón verde Buscar.' },
      elegirProducto: { selector: '#ms-resultados', texto: 'Toca la foto de la zapatilla que te guste.' },
      elegirTalla: { selector: '#ms-tallas', texto: 'Toca el número de tu talla, por ejemplo 38.' },
      agregar: { selector: '#ms-agregar', permitir: '#ms-tallas', texto: 'Toca el botón verde, Añadir.' },
      irCarrito: { selector: '#ms-carrito', texto: 'Toca Carrito, en la barra de abajo.' },
      pagar: { selector: '#ms-pagar', texto: 'Toca el botón verde, Ir a pagar.' },
      confirmar: { selector: '#ms-confirmar', permitir: '#ms-revision', texto: 'Revisa tus datos y toca Continuar al pago.' }
    }[pasoId]);

  window.PasoTiendasFuturo = Object.freeze({ MAPEADOR });
})();
