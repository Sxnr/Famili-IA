package cl.pasoapaso.app.reglas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MotorReglasTest {

    private fun evaluar(nodos: List<Nodo>, peticion: Peticion = Peticion.COMPRAR) =
        MotorReglas.evaluar(Enmascarador.enmascarar(nodos), peticion)

    @Test fun inicio_pide_tocar_el_buscador() {
        val r = evaluar(PantallasMl.inicio())
        assertEquals(TipoResultado.INSTRUCCION, r.tipo)
        assertEquals(EstadoMl.INICIO, r.estado)
        assertEquals("ml_inicio_buscar", r.fraseId)
        assertEquals("ml_inicio_buscar_explicacion", r.explicacionId)
        assertEquals(Caja(40, 120, 900, 220), r.caja)
    }

    @Test fun con_el_buscador_abierto_pide_escribir() {
        val r = evaluar(PantallasMl.escribiendo())
        assertEquals(EstadoMl.ESCRIBIENDO, r.estado)
        assertEquals("ml_escribir_busqueda", r.fraseId)
    }

    @Test fun resultados_marca_la_tarjeta_completa_del_producto() {
        val r = evaluar(PantallasMl.resultados())
        assertEquals(EstadoMl.RESULTADOS, r.estado)
        assertEquals("ml_resultados_producto", r.fraseId)
        assertEquals("tarjeta1", r.nodoId) // el ancestro tocable, no solo el precio
        assertEquals(Caja(20, 600, 530, 1500), r.caja)
    }

    @Test fun producto_sin_talla_pide_la_talla() {
        val r = evaluar(PantallasMl.productoSinTalla())
        assertEquals(EstadoMl.PRODUCTO_TALLA, r.estado)
        assertEquals("ml_producto_talla", r.fraseId)
        assertEquals(Caja(40, 1480, 180, 1600), r.caja) // la primera opción, "38"
    }

    @Test fun producto_con_talla_pide_agregar_al_carrito() {
        val r = evaluar(PantallasMl.productoConTalla())
        assertEquals(EstadoMl.PRODUCTO_LISTO, r.estado)
        assertEquals("ml_producto_agregar", r.fraseId)
        assertEquals("agregar", r.nodoId)
    }

    @Test fun carrito_pide_continuar() {
        val r = evaluar(PantallasMl.carrito())
        assertEquals(EstadoMl.CARRITO, r.estado)
        assertEquals("ml_carrito_continuar", r.fraseId)
        assertEquals("continuar", r.nodoId)
    }

    @Test fun pago_pausa_y_no_marca_nada() {
        for (peticion in Peticion.entries) {
            val r = evaluar(PantallasMl.pago(), peticion)
            assertEquals(TipoResultado.PAUSA_PAGO, r.tipo)
            assertEquals(MotorReglas.FRASE_PAUSA, r.fraseId)
            assertNull(r.caja)
            assertNull(r.nodoId)
        }
    }

    @Test fun formulario_de_tarjeta_tambien_pausa() {
        val r = evaluar(PantallasMl.formularioTarjeta(), Peticion.NO_SE)
        assertEquals(TipoResultado.PAUSA_PAGO, r.tipo)
    }

    @Test fun mensaje_sospechoso_alerta_con_las_3_reglas() {
        for (peticion in Peticion.entries) {
            val r = evaluar(PantallasMl.mensajeSospechoso(), peticion)
            assertEquals(TipoResultado.ALERTA_ESTAFA, r.tipo)
            assertEquals("ml_alerta_estafa", r.fraseId)
            assertEquals(MotorReglas.REGLAS, r.frasesExtra)
        }
    }

    @Test fun esto_es_seguro_sin_senales_pasa_a_la_capa_2() {
        val r = evaluar(PantallasMl.productoConTalla(), Peticion.SEGURIDAD)
        assertEquals(TipoResultado.SIN_RESOLVER, r.tipo)
    }

    @Test fun pantalla_desconocida_pasa_a_la_capa_2() {
        assertEquals(TipoResultado.SIN_RESOLVER, evaluar(PantallasMl.pantallaTranquila()).tipo)
    }

    @Test fun no_se_que_hacer_sigue_el_mismo_guion() {
        assertEquals("ml_carrito_continuar", evaluar(PantallasMl.carrito(), Peticion.NO_SE).fraseId)
    }

    @Test fun normaliza_tildes_y_mayusculas() {
        assertEquals("pagar y finalizar", normalizar("  PAGAR   y Finalizar "))
        assertEquals("codigo de verificacion", normalizar("Código de verificación"))
        assertTrue(MotorReglas.esPantallaDePago(listOf(Nodo("a", texto = "FINALIZA TU COMPRA", caja = Caja(0, 0, 1, 1)))))
        assertFalse(MotorReglas.esPantallaDePago(PantallasMl.carrito()))
    }

    @Test fun cada_instruccion_trae_nodo_y_caja() {
        listOf(PantallasMl.inicio(), PantallasMl.resultados(), PantallasMl.productoSinTalla(), PantallasMl.productoConTalla(), PantallasMl.carrito())
            .forEach { pantalla ->
                val r = evaluar(pantalla)
                assertNotNull(r.nodoId)
                assertFalse(r.caja!!.vacia)
            }
    }
}
