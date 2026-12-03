package cl.pasoapaso.app.reglas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EnmascaradorTest {
    private val oculto = Enmascarador.OCULTO
    private fun nodo(texto: String, pista: String = "", idVista: String = "", editable: Boolean = false, clave: Boolean = false) =
        Nodo("n1", texto = texto, pista = pista, idVista = idVista, editable = editable, esClave = clave, caja = Caja(0, 0, 10, 10))

    @Test fun tarjeta_de_13_a_19_digitos() {
        assertEquals("Tarjeta $oculto", Enmascarador.enmascararTexto("Tarjeta 4111 1111 1111 1111"))
        assertEquals(oculto, Enmascarador.enmascararTexto("4111-1111-1111-1"))
        assertEquals(oculto, Enmascarador.enmascararTexto("1234567890123456789"))
        assertEquals("Visa **** 1111", Enmascarador.enmascararTexto("Visa **** 1111")) // los 4 últimos ya vienen ocultos
    }

    @Test fun rut_con_y_sin_puntos() {
        assertEquals("RUT $oculto", Enmascarador.enmascararTexto("RUT 12.345.678-9"))
        assertEquals(oculto, Enmascarador.enmascararTexto("7654321-K"))
    }

    @Test fun clave_y_cvv_se_ocultan_enteros() {
        assertEquals(oculto, Enmascarador.enmascarar(nodo("miClave123", clave = true)).texto)
        assertEquals(oculto, Enmascarador.enmascarar(nodo("123", pista = "Código de seguridad", editable = true)).texto)
        assertEquals(oculto, Enmascarador.enmascarar(nodo("987", idVista = "com.mercadolibre:id/cvv", editable = true)).texto)
        assertEquals(oculto, Enmascarador.enmascarar(nodo("Los Aromos", pista = "Dirección", editable = true)).texto)
    }

    @Test fun correo_telefono_y_direccion() {
        val limpio = Enmascarador.enmascararTexto("Escríbeme a ana.perez@gmail.com o al +56 9 8765 4321, vivo en Av. Providencia 1234")
        assertFalse(limpio.contains("ana.perez"))
        assertFalse(limpio.contains("8765"))
        assertFalse(limpio.contains("1234"))
        assertTrue(limpio.contains(oculto))
    }

    @Test fun no_toca_precios_ni_tallas_ni_botones() {
        listOf("$ 32.990", "6 cuotas sin interés", "Talla: 40", "Agregar al carrito", "Cambiar dirección", "+1000 vendidos")
            .forEach { assertEquals(it, Enmascarador.enmascararTexto(it)) }
    }
}
