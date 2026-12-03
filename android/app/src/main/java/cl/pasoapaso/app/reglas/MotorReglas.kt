package cl.pasoapaso.app.reglas

/**
 * CAPA 1 · Reglas locales (gratis, sin internet, siempre primero).
 *
 * Recibe la lista de nodos YA enmascarados + lo que pidió la persona y reconoce la pantalla de
 * Mercado Libre por sus textos visibles (sin tildes ni mayúsculas). Devuelve UNA instrucción con
 * el nodo donde tocar, la pausa de pago, una alerta de estafa o SIN_RESOLVER (pasa a la capa 2).
 */
object MotorReglas {

    /** Frases de la pantalla de pago: ahí no se analiza ni se envía nada. */
    private val TEXTOS_PAGO = listOf("finaliza tu compra", "pagar y finalizar", "medios de pago")
    private val CAMPOS_TARJETA = Regex("numero de (la )?tarjeta|card.?number|cvv|cvc|codigo de seguridad|fecha de vencimiento|vencimiento \\(mm/aa\\)")

    /** Señales de riesgo (texto normalizado). Cada patrón cuenta como UNA señal. */
    private val SENALES_RIESGO = listOf(
        Regex("transferencia|transfiere|transferir|deposita|deposito"),
        Regex("cuenta (corriente|rut|vista|bancaria)|n(ro|umero)\\.? de cuenta|cuenta\\D{0,15}(\\d{5,}|\\[oculto\\])"),
        // Pedir la clave o el código que llegó por SMS (una pantalla de inicio de sesión normal no cuenta)
        Regex("(envia|enviame|comparte|compartenos|entrega|dame|dime|manda|mandame|confirma)\\w*( tu| la| el| tus)? (clave|contrasena|codigo)|codigo que te (llego|enviamos)"),
        Regex("fuera de (la app|mercado libre|la aplicacion)|paga(me)? por whatsapp|escribeme al whatsapp|por fuera"),
        Regex("https?://(?!([\\w-]+\\.)*mercadoli(b|v)re\\.)|\\bwww\\.(?!mercadoli(b|v)re)|bit\\.ly")
    )

    private val PRECIO = Regex("\\$\\s?\\d")
    private val TALLA_ELEGIDA = Regex("talla\\s*:?\\s*\\d")
    private val OPCION_TALLA = Regex("^\\d{1,2}([.,]5)?( (us|ar|cl|br|eu))?$")

    fun evaluar(nodos: List<Nodo>, peticion: Peticion): Resultado {
        val textos = nodos.map { normalizar(it.todo) }

        // 1. Pago: nunca se analiza (aunque la persona pregunte otra cosa)
        if (esPantallaDePago(nodos, textos)) {
            return Resultado(TipoResultado.PAUSA_PAGO, EstadoMl.PAGO, fraseId = FRASE_PAUSA)
        }

        // 2. Estafa: con "¿Esto es seguro?" basta UNA señal; si no, hacen falta dos distintas
        val senales = contarSenales(textos)
        if (senales >= (if (peticion == Peticion.SEGURIDAD) 1 else 2)) {
            return Resultado(TipoResultado.ALERTA_ESTAFA, EstadoMl.SOSPECHOSO, fraseId = "ml_alerta_estafa", frasesExtra = REGLAS)
        }
        if (peticion == Peticion.SEGURIDAD) return sinResolver() // sin señales: lo decide la capa 2

        // 3. Escribiendo la búsqueda (campo con foco)
        nodos.firstOrNull { it.editable && it.enfocado && esBuscador(it) }?.let {
            return instruccion(EstadoMl.ESCRIBIENDO, "ml_escribir_busqueda", it, nodos)
        }

        val agregar = buscar(nodos, "agregar al carrito")
        val comprarAhora = buscar(nodos, "comprar ahora")

        // 4. Carrito: "Carrito" + "Continuar" (y no es la página de un producto)
        val continuar = buscar(nodos, "continuar")
        if (continuar != null && agregar == null && textos.any { it.contains("carrito") }) {
            return instruccion(EstadoMl.CARRITO, "ml_carrito_continuar", continuar, nodos)
        }

        // 5. Producto: primero la talla (si hay que elegirla), después Agregar al carrito
        if (agregar != null || comprarAhora != null) {
            if (tallaPendiente(textos)) {
                val opcion = nodos.firstOrNull { OPCION_TALLA.matches(normalizar(it.todo)) && (it.clicable || it.idClicable != null) }
                    ?: nodos.firstOrNull { normalizar(it.todo).startsWith("talla") || normalizar(it.todo).startsWith("elige") }
                if (opcion != null) return instruccion(EstadoMl.PRODUCTO_TALLA, "ml_producto_talla", opcion, nodos)
            }
            return if (agregar != null) instruccion(EstadoMl.PRODUCTO_LISTO, "ml_producto_agregar", agregar, nodos)
            else instruccion(EstadoMl.PRODUCTO_LISTO, "ml_producto_comprar", comprarAhora!!, nodos)
        }

        // 6. Resultados: muchos precios y "vendidos" o "cuotas"
        val precios = nodos.filter { PRECIO.containsMatchIn(it.todo) }
        if (precios.size >= 3 && textos.any { it.contains("vendido") || it.contains("cuotas") }) {
            return instruccion(EstadoMl.RESULTADOS, "ml_resultados_producto", precios.first(), nodos)
        }

        // 7. Inicio: el buscador "Buscar en Mercado Libre"
        buscar(nodos, "buscar en mercado libre")?.let {
            return instruccion(EstadoMl.INICIO, "ml_inicio_buscar", it, nodos)
        }

        return sinResolver()
    }

    fun esPantallaDePago(nodos: List<Nodo>, textos: List<String> = nodos.map { normalizar(it.todo) }): Boolean =
        textos.any { t -> TEXTOS_PAGO.any { t.contains(it) } } ||
            nodos.any { n -> n.editable && CAMPOS_TARJETA.containsMatchIn(normalizar("${n.idVista} ${n.pista} ${n.descripcion}")) }

    private fun contarSenales(textos: List<String>): Int {
        val todo = textos.joinToString(" \n ")
        return SENALES_RIESGO.count { it.containsMatchIn(todo) }
    }

    private fun tallaPendiente(textos: List<String>): Boolean {
        val hayTalla = textos.any { it.contains("talla") || it.startsWith("elige") }
        val elegida = textos.any { TALLA_ELEGIDA.containsMatchIn(it) || it.contains("talla elegida") }
        return hayTalla && !elegida
    }

    private fun esBuscador(nodo: Nodo): Boolean {
        val nombre = normalizar("${nodo.idVista} ${nodo.pista} ${nodo.descripcion}")
        return nombre.contains("search") || nombre.contains("busca") || normalizar(nodo.texto).contains("buscar")
    }

    /** Primer nodo que contiene la frase (prefiere los tocables). */
    private fun buscar(nodos: List<Nodo>, frase: String): Nodo? {
        val candidatos = nodos.filter { normalizar(it.todo).contains(frase) }
        return candidatos.firstOrNull { it.clicable } ?: candidatos.firstOrNull { it.idClicable != null } ?: candidatos.firstOrNull()
    }

    /** Si el nodo no es tocable, se marca su ancestro tocable (la tarjeta completa del producto, por ejemplo). */
    private fun objetivo(nodo: Nodo, nodos: List<Nodo>): Nodo =
        if (nodo.clicable || nodo.idClicable == null) nodo else nodos.firstOrNull { it.id == nodo.idClicable } ?: nodo

    private fun instruccion(estado: EstadoMl, fraseId: String, nodo: Nodo, nodos: List<Nodo>): Resultado {
        val destino = objetivo(nodo, nodos)
        return Resultado(
            TipoResultado.INSTRUCCION, estado, fraseId = fraseId, explicacionId = "${fraseId}_explicacion",
            nodoId = destino.id, caja = destino.caja
        )
    }

    private fun sinResolver() = Resultado(TipoResultado.SIN_RESOLVER, EstadoMl.DESCONOCIDO)

    /** Frase de la pausa de pago (la misma de la tienda real web). */
    const val FRASE_PAUSA = "real_pago"
    /** Las 3 reglas que acompañan a una alerta de estafa. */
    val REGLAS = listOf("regla_no_transfieras", "regla_no_claves", "regla_familiar")
}
