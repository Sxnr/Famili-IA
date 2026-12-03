package cl.pasoapaso.app.reglas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MotorReglasTest {

    private fun evaluar(nodos: List<Nodo>, peticion: Peticion = Peticion.COMPRAR, objetivo: String = "", memoria: Map<String, String> = emptyMap(), talla: String? = null) =
        MotorReglas.evaluar(Enmascarador.enmascarar(nodos), peticion, objetivo, memoria, talla)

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
        assertEquals(EstadoMl.PRODUCTO_VARIANTE, r.estado)
        assertEquals("ml_toca_talla", r.fraseId)
        assertEquals("ml_elegir_explicacion", r.explicacionId)
        assertEquals(Caja(40, 1480, 340, 1600), r.caja) // el GRUPO de tallas (38 y 39)
    }

    @Test fun producto_con_talla_pide_agregar_al_carrito() {
        val r = evaluar(PantallasMl.productoConTalla())
        assertEquals(EstadoMl.PRODUCTO_LISTO, r.estado)
        assertEquals("ml_producto_agregar", r.fraseId)
        assertEquals("agregar", r.nodoId)
        assertEquals("ml_confirmar_agregar", r.plantillaId)
        assertEquals("talla 40", r.valores["elegido"])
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
        assertEquals(TipoResultado.SIN_RESOLVER, evaluar(PantallasMl.pantallaTranquila(), Peticion.SEGURIDAD).tipo)
        // En una ficha sin señales raras: responde ("No veo nada raro…") y da el paso siguiente
        val r = evaluar(PantallasMl.productoConTalla(), Peticion.SEGURIDAD)
        assertEquals(TipoResultado.INSTRUCCION, r.tipo)
        assertEquals("ml_seguro_ficha", r.antesId)
        assertEquals("agregar", r.nodoId)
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

    // ---------- v2: cualquier producto ----------

    @Test fun ficha_con_medios_de_pago_cuotas_y_credito_no_pausa() {
        val r = evaluar(PantallasMl.productoConMediosDePago(), objetivo = "pantalón")
        assertEquals(TipoResultado.INSTRUCCION, r.tipo)
        assertEquals(EstadoMl.PRODUCTO_LISTO, r.estado)
        assertEquals("agregar2", r.nodoId)
        assertFalse(MotorReglas.esPantallaDePago(PantallasMl.productoConMediosDePago()))
    }

    @Test fun resultados_con_texto_en_el_buscador_gana_a_inicio() {
        val r = evaluar(PantallasMl.resultadosPantalon(), objetivo = "pantalón")
        assertEquals(EstadoMl.RESULTADOS, r.estado)
        assertEquals("ml_resultados_objetivo", r.plantillaId)
        assertEquals("el pantalón", r.valores["el_objetivo"])
        assertEquals("t1", r.nodoId)
    }

    @Test fun resultados_sin_objetivo_igual_funcionan() {
        val r = evaluar(PantallasMl.resultadosPantalon())
        assertEquals(EstadoMl.RESULTADOS, r.estado)
        assertNull(r.plantillaId)
        assertEquals("ml_resultados_producto", r.fraseId)
    }

    @Test fun busqueda_distinta_ofrece_buscar_el_objetivo() {
        val r = evaluar(PantallasMl.resultadosPantalon(), objetivo = "tetera")
        assertEquals(EstadoMl.BUSQUEDA_DISTINTA, r.estado)
        assertEquals("ml_resultados_otro", r.plantillaId)
        assertEquals("pantalon", r.valores["consulta"])
        assertEquals("tetera", r.valores["objetivo"])
        assertEquals(Caja(120, 110, 1000, 210), r.cajaBuscador)
        assertEquals("Estás viendo pantalon. ¿Quieres buscar tetera?",
            Objetivo.rellenar("Estás viendo {consulta}. ¿Quieres buscar {objetivo}?", r.valores))
    }

    @Test fun inicio_con_precios_y_placeholder_sigue_siendo_inicio() {
        val r = evaluar(PantallasMl.inicioConPrecios(), objetivo = "pantalón")
        assertEquals(EstadoMl.INICIO, r.estado)
        assertEquals("ml_buscar_objetivo", r.plantillaId)
    }

    @Test fun escribiendo_usa_el_objetivo() {
        val r = evaluar(PantallasMl.escribiendo(), objetivo = "pantalón")
        assertEquals(EstadoMl.ESCRIBIENDO, r.estado)
        assertEquals("ml_escribir_objetivo", r.plantillaId)
        assertEquals("pantalón", r.valores["objetivo"])
    }

    @Test fun checkout_confirmar_compra_pausa_y_evita_el_total() {
        val r = evaluar(PantallasMl.checkoutConfirmar())
        assertEquals(TipoResultado.PAUSA_PAGO, r.tipo)
        assertTrue(r.evitar.contains(Caja(40, 2150, 1040, 2260)))
        assertTrue(r.evitar.contains(Caja(40, 1900, 1040, 1980)))
        assertEquals(TipoResultado.PAUSA_PAGO, evaluar(PantallasMl.pago()).tipo)
    }

    @Test fun color_sin_elegir_pide_el_color() {
        val r = evaluar(PantallasMl.productoColorPendiente(), objetivo = "polera")
        assertEquals(EstadoMl.PRODUCTO_VARIANTE, r.estado)
        assertEquals("ml_elegir_color", r.fraseId)
        assertEquals("negro", r.nodoId)
    }

    @Test fun capacidad_sin_elegir_pide_la_capacidad() {
        val r = evaluar(PantallasMl.productoCapacidadPendiente(), objetivo = "celular")
        assertEquals("ml_elegir_capacidad", r.fraseId)
        assertEquals("gb128", r.nodoId)
    }

    @Test fun sin_variantes_va_directo_a_agregar() {
        val r = evaluar(PantallasMl.productoSinVariantes(), objetivo = "tetera")
        assertEquals(EstadoMl.PRODUCTO_LISTO, r.estado)
        assertEquals("agregar3", r.nodoId)
    }

    @Test fun objetivo_articulos_y_coincidencias() {
        assertEquals("el pantalón", Objetivo.conArticulo("pantalón"))
        assertEquals("la tetera", Objetivo.conArticulo("Tetera"))
        assertEquals("las zapatillas", Objetivo.conArticulo("zapatillas"))
        assertEquals("los pañales", Objetivo.conArticulo("pañales"))
        assertEquals("la polera", Objetivo.conArticulo("una polera"))
        assertEquals("el celular", Objetivo.conArticulo("un celular"))
        assertTrue(Objetivo.coincide("pantalón", "Pantalones Jeans"))
        assertTrue(Objetivo.coincide("zapatillas", "zapatilla running"))
        assertFalse(Objetivo.coincide("tetera", "pantalon"))
        assertEquals("Escribe pantalón y toca la lupa", Objetivo.rellenar("Escribe {objetivo} y toca la lupa", mapOf("objetivo" to "pantalón")))
    }

    // ---------- v3: pantallas reales ----------

    @Test fun resultados_reales_con_precio_partido_son_resultados_y_no_inicio() {
        val pantalla = PantallasMl.resultadosRealesZapatillas()
        assertEquals(2, MotorReglas.cantidadDePrecios(pantalla.filter { it.texto != "Mismo precio en 6 cuotas de \$ 4.165" }))
        val r = evaluar(pantalla, objetivo = "zapatillas")
        assertEquals(EstadoMl.RESULTADOS, r.estado)
        assertEquals("ml_resultados_objetivo", r.plantillaId)
        assertEquals("las zapatillas", r.valores["el_objetivo"])
        assertEquals("z1", r.nodoId)
        // sin objetivo también: muchas señales de lista
        assertEquals(EstadoMl.RESULTADOS, evaluar(pantalla).estado)
    }

    @Test fun ficha_con_botones_fuera_de_pantalla_pide_bajar_sin_resaltar_lo_invisible() {
        val pantalla = PantallasMl.fichaRealBotonesAbajo()
        val r = evaluar(pantalla, objetivo = "zapatillas")
        assertEquals(TipoResultado.INSTRUCCION, r.tipo)
        assertEquals(EstadoMl.PRODUCTO_BAJAR, r.estado)
        assertEquals("ml_tallas_abajo", r.fraseId)
        assertEquals(Accion.BAJAR, r.accion)
        assertEquals("paginaFicha", r.nodoId)
        assertNull(r.caja)
        assertTrue(MotorReglas.hayMasAbajo(pantalla))
        // "Medios de pago" escondido más abajo no pausa
        assertFalse(r.tipo == TipoResultado.PAUSA_PAGO)
    }

    @Test fun ficha_con_botones_a_la_vista_no_cambia() {
        val visible = PantallasMl.fichaRealBotonesAbajo().map { it.copy(visible = true) }
        val r = evaluar(visible, objetivo = "zapatillas")
        assertEquals(EstadoMl.PRODUCTO_VARIANTE, r.estado)
        assertEquals("ml_toca_talla", r.fraseId)
        assertEquals("ml_talla_unica", r.plantillaId)
        assertEquals("40", r.valores["talla"])
    }

    // ---------- v4: ficha real de Lippi ----------

    @Test fun a_color_elegido_y_talla_por_elegir_pide_la_talla_y_nunca_categorias() {
        val r = evaluar(PantallasMl.fichaLippi(), objetivo = "zapatilla")
        assertEquals(EstadoMl.PRODUCTO_VARIANTE, r.estado)
        assertEquals("ml_toca_talla", r.fraseId)
        assertEquals("ml_talla_unica", r.plantillaId) // "Solo queda la talla 43…"
        assertEquals("43", r.valores["talla"])
        assertEquals("t43", r.nodoId)
        assertNotEquals("categorias", r.nodoId)
        assertEquals(Caja(40, 1680, 300, 1800), r.caja)
        assertTrue(r.resumen.contains("color Negro"))
    }

    @Test fun b_talla_43_y_boton_visible_confirma_y_marca_agregar() {
        val r = evaluar(PantallasMl.fichaLippi(talla = "43", conBoton = true), objetivo = "zapatilla")
        assertEquals(EstadoMl.PRODUCTO_LISTO, r.estado)
        assertEquals("agregarLippi", r.nodoId)
        assertEquals("ml_confirmar_agregar", r.plantillaId)
        assertEquals("talla 43, color Negro", r.valores["elegido"])
        assertEquals(Caja(40, 1680, 300, 1800), r.cajaTallas) // para "Cambiar talla"
    }

    @Test fun c_talla_elige_pero_opcion_marcada_es_igual_que_elegida() {
        val r = evaluar(PantallasMl.fichaLippi(seleccionada = true, conBoton = true), objetivo = "zapatilla")
        assertEquals("agregarLippi", r.nodoId)
        assertEquals("talla 43, color Negro", r.valores["elegido"])
    }

    @Test fun d_memoria_del_toque_en_43_aunque_la_etiqueta_no_cambie() {
        val r = evaluar(PantallasMl.fichaLippi(conBoton = true), objetivo = "zapatilla", memoria = mapOf("talla" to "43"))
        assertEquals("agregarLippi", r.nodoId)
        assertEquals("talla 43, color Negro", r.valores["elegido"])
        // sin memoria, la talla sigue pendiente
        assertEquals("ml_toca_talla", evaluar(PantallasMl.fichaLippi(conBoton = true), objetivo = "zapatilla").fraseId)
    }

    @Test fun e_ficha_sin_talla_ni_botones_ofrece_bajar_por_mi() {
        val r = evaluar(PantallasMl.fichaSoloArriba(), objetivo = "zapatilla")
        assertEquals(EstadoMl.PRODUCTO_BAJAR, r.estado)
        assertEquals("ml_tallas_abajo", r.fraseId)
        assertEquals(Accion.BAJAR, r.accion)
        assertEquals("paginaArriba", r.nodoId)
        assertNull(r.caja)
    }

    @Test fun solo_comprar_ahora_visible_lo_menciona() {
        val pantalla = PantallasMl.fichaLippi(talla = "43", conBoton = true).filter { !it.todo.contains("Agregar") }
        val r = evaluar(pantalla, objetivo = "zapatilla")
        assertEquals("ml_confirmar_comprar", r.plantillaId)
    }

    @Test fun esto_es_seguro_en_la_ficha_responde_por_la_tienda_y_da_el_paso() {
        val r = evaluar(PantallasMl.fichaLippi(talla = "43", conBoton = true), Peticion.SEGURIDAD, objetivo = "zapatilla")
        assertEquals(TipoResultado.INSTRUCCION, r.tipo)
        assertEquals("ml_seguro_tienda", r.antesId)
        assertEquals("Tienda oficial Lippi", r.valores["vendedor"])
        assertEquals("agregarLippi", r.nodoId)
    }

    @Test fun la_barra_de_abajo_es_navegacion() {
        val pantalla = PantallasMl.fichaLippi()
        val categorias = pantalla.first { it.id == "categorias" }
        assertTrue(Ficha.esNavegacion(categorias, pantalla))
        assertFalse(Ficha.esNavegacion(pantalla.first { it.id == "t43" }, pantalla))
        assertTrue(Ficha.esOpcionTalla("43 / 43 CL"))
        assertTrue(Ficha.esOpcionTalla("M"))
        assertFalse(Ficha.esOpcionTalla("Categorías"))
        assertTrue(Ficha.esRopaOCalzado("zapatilla"))
        assertFalse(Ficha.esRopaOCalzado("tetera"))
    }

    /* ===== v5: ficha robusta ===== */

    @Test fun a_tallas_visibles_abajo_pide_tocar_nunca_mas_abajo() {
        val r = evaluar(PantallasMl.fichaNewBalanceTallasAbajo(), objetivo = "zapatillas new balance")
        assertEquals("ml_toca_talla", r.fraseId)
        assertEquals(Accion.ELEGIR_VARIANTE, r.accion)
        assertNull(r.plantillaId)
        assertEquals(4, r.opcionesTalla.size)
        assertEquals(Caja(40, 1780, 980, 1900), r.caja)
        assertEquals(Caja(0, 1770, 1080, 1910), r.filaTallas)
        assertTrue(r.ofrecerTalla)
        assertNotEquals("ml_tallas_abajo", r.fraseId)
    }

    @Test fun b_cantidad_visible_sin_tallas_nunca_es_talla_1_y_sube() {
        val r = evaluar(PantallasMl.fichaNewBalancePasada(), objetivo = "zapatillas new balance")
        assertNotEquals("ml_talla_unica", r.plantillaId)
        assertNull(r.valores["talla"])
        assertEquals(Accion.SUBIR, r.accion)
        assertEquals("ml_tallas_arriba", r.fraseId)
    }

    @Test fun c_la_cantidad_no_entra_al_grupo_de_tallas() {
        val pantalla = PantallasMl.fichaNewBalanceConCantidad()
        val r = evaluar(pantalla, objetivo = "zapatillas")
        assertEquals(3, r.opcionesTalla.size)
        val cantidad = pantalla.filter { it.id == "cant" || it.id == "dos" }.map { it.caja }
        assertTrue(r.opcionesTalla.none { o -> cantidad.any { it.seCruzaCon(o) } })
        assertEquals(Ficha.Bloque.CANTIDAD, Ficha.bloqueDe(pantalla.first { it.id == "dos" }, pantalla))
        assertEquals(Ficha.Bloque.TALLA, Ficha.bloqueDe(pantalla.first { it.id == "c1" }, pantalla))
    }

    @Test fun d_la_talla_agotada_no_se_ofrece() {
        val r = evaluar(PantallasMl.fichaDosTallasUnaAgotada(), objetivo = "zapatillas")
        assertEquals(1, r.opcionesTalla.size)
        assertEquals("ml_talla_unica", r.plantillaId)
        assertEquals("40", r.valores["talla"])
        val fila = evaluar(PantallasMl.fichaNewBalanceTallasAbajo(agotada = true), objetivo = "zapatillas")
        assertEquals(3, fila.opcionesTalla.size)
        assertFalse(fila.opcionesTalla.contains(Caja(280, 1780, 500, 1900)))
    }

    @Test fun e_dime_tu_talla_resalta_solo_esa() {
        val r = evaluar(PantallasMl.fichaNewBalanceConCantidad(), objetivo = "zapatillas", talla = "41")
        assertEquals("ml_tu_talla_aqui", r.plantillaId)
        assertEquals("c1", r.nodoId)
        assertEquals(Caja(280, 1340, 500, 1460), r.caja)
        val no = evaluar(PantallasMl.fichaDosTallasUnaAgotada(), objetivo = "zapatillas", talla = "41")
        assertEquals("ml_tu_talla_no", no.plantillaId)
        val fuera = evaluar(PantallasMl.fichaNewBalanceTallasAbajo(), objetivo = "zapatillas", talla = "42")
        assertEquals(Accion.MAS_TALLAS, fuera.accion)
        assertEquals("ml_mas_tallas", fuera.fraseId)
    }

    @Test fun f_cantidad_2_al_confirmar_avisa() {
        val r = evaluar(PantallasMl.fichaNewBalanceConCantidad(cantidad = 2, talla = "41"), objetivo = "zapatillas")
        assertEquals(EstadoMl.PRODUCTO_LISTO, r.estado)
        assertEquals("agregarCc", r.nodoId)
        assertEquals(listOf("ml_cantidad_varias"), r.avisos)
        assertEquals("2", r.valores["cantidad"])
        val uno = evaluar(PantallasMl.fichaNewBalanceConCantidad(cantidad = 1, talla = "41"), objetivo = "zapatillas")
        assertTrue(uno.avisos.isEmpty())
        assertEquals("talla 41", uno.valores["elegido"])
    }

    @Test fun g_la_burbuja_nunca_tapa_el_objetivo() {
        val objetivos = listOf(Caja(40, 200, 1040, 320), Caja(40, 1100, 1040, 1250), Caja(40, 1900, 1040, 2050), Caja(40, 1780, 980, 1900))
        for (o in objetivos) for (alto in listOf(500, 900, 1600)) {
            val l = Colocacion.calcular(2340, 80, 2180, o, alto, 260)
            assertFalse("tapa $o con $alto", Colocacion.tapa(l, o))
            assertTrue(l.y >= 80 || l.alto == 0)
        }
        assertFalse(Colocacion.calcular(2340, 80, 2180, objetivos[2], 500, 260).debajo)
        assertTrue(Colocacion.calcular(2340, 80, 2180, objetivos[0], 500, 260).debajo)
        val precio = Caja(40, 1100, 400, 1180)
        val l = Colocacion.calcular(2340, 80, 2180, Caja(40, 1300, 1040, 1420), 500, 260, evitar = listOf(precio))
        assertFalse(Colocacion.tapa(l, precio))
    }
}
