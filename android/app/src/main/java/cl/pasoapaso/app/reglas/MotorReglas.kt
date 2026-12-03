package cl.pasoapaso.app.reglas

/**
 * CAPA 1 · Reglas locales (gratis, sin internet, siempre primero).
 *
 * Recibe la lista de nodos YA enmascarados, lo que pidió la persona y lo que quiere comprar
 * ([objetivo], cualquier producto: "pantalón", "tetera"…). Reconoce la pantalla de Mercado Libre
 * por sus textos visibles (sin tildes ni mayúsculas) y devuelve UNA instrucción con el nodo donde
 * tocar, la pausa de pago, una alerta de estafa o SIN_RESOLVER (pasa a la capa 2).
 */
object MotorReglas {

    /** Solo el checkout real. "Medios de pago", "cuotas" o "Mercado Crédito" en una ficha NO pausan. */
    private val TEXTOS_PAGO = listOf("finaliza tu compra", "pagar y finalizar", "confirmar compra", "confirma tu compra")
    private val CAMPOS_TARJETA = Regex("numero de (la )?tarjeta|card.?number|cvv|cvc|codigo de seguridad|fecha de vencimiento|vencimiento \\(mm/aa\\)")
    /** Lo que la burbuja de pausa no debe tapar. */
    private val ZONAS_PAGO = listOf("pagar y finalizar", "confirmar compra", "confirma tu compra", "total")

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
    const val PLACEHOLDER = "buscar en mercado libre"

    /** Selectores de variantes: etiqueta normalizada → id de frase (ml_elegir_<id>). */
    private val VARIANTES = listOf(
        "talla" to "talla", "color" to "color", "capacidad" to "capacidad", "tamano" to "tamano",
        "modelo" to "modelo", "elige" to "opcion", "selecciona" to "opcion"
    )
    /** "Talla: 40", "Color: Negro", "Capacidad: 128 GB" → ya elegida. "Talla:" sola → pendiente. */
    private val ELEGIDA = Regex("^(talla|color|capacidad|tamano|modelo)\\s*:\\s*\\S")

    fun evaluar(nodos: List<Nodo>, peticion: Peticion, objetivo: String = ""): Resultado {
        val textos = nodos.map { normalizar(it.todo) }
        val obj = Objetivo.limpio(objetivo)

        // 1. Pago real: nunca se analiza (aunque la persona pregunte otra cosa)
        if (esPantallaDePago(nodos, textos)) {
            return Resultado(TipoResultado.PAUSA_PAGO, EstadoMl.PAGO, fraseId = FRASE_PAUSA, evitar = zonasDePago(nodos))
        }

        // 2. Estafa: con "¿Esto es seguro?" basta UNA señal; si no, hacen falta dos distintas
        val senales = contarSenales(textos)
        if (senales >= (if (peticion == Peticion.SEGURIDAD) 1 else 2)) {
            return Resultado(TipoResultado.ALERTA_ESTAFA, EstadoMl.SOSPECHOSO, fraseId = "ml_alerta_estafa", frasesExtra = REGLAS)
        }
        if (peticion == Peticion.SEGURIDAD) return sinResolver() // sin señales: lo decide la capa 2

        // 3. Escribiendo la búsqueda (campo con foco)
        nodos.firstOrNull { it.editable && it.enfocado && esBuscador(it) }?.let {
            return instruccion(EstadoMl.ESCRIBIENDO, "ml_escribir_busqueda", it, nodos, obj, plantilla = "ml_escribir_objetivo")
        }

        val agregar = buscar(nodos, "agregar al carrito")
        val comprarAhora = buscar(nodos, "comprar ahora")

        // 4. Carrito: "Carrito" + "Continuar" (y no es la página de un producto)
        val continuar = buscar(nodos, "continuar")
        if (continuar != null && agregar == null && textos.any { it.contains("carrito") }) {
            return instruccion(EstadoMl.CARRITO, "ml_carrito_continuar", continuar, nodos, obj)
        }

        // 5. Producto: primero las variantes sin elegir (talla, color…), después Agregar al carrito
        if (agregar != null || comprarAhora != null) {
            variantePendiente(nodos)?.let { (tipo, nodo) ->
                return instruccion(EstadoMl.PRODUCTO_VARIANTE, "ml_elegir_$tipo", nodo, nodos, obj, explicacion = "ml_elegir_explicacion")
            }
            return if (agregar != null) instruccion(EstadoMl.PRODUCTO_LISTO, "ml_producto_agregar", agregar, nodos, obj)
            else instruccion(EstadoMl.PRODUCTO_LISTO, "ml_producto_comprar", comprarAhora!!, nodos, obj)
        }

        val precios = nodos.filter { PRECIO.containsMatchIn(it.todo) }

        // 6. Resultados ANTES que inicio: el buscador tiene algo escrito (no el placeholder) y hay 2+ precios
        val buscador = buscadorConConsulta(nodos)
        if (buscador != null && precios.size >= 2) {
            val consulta = buscador.texto.trim()
            if (obj.isNotBlank() && !Objetivo.coincide(obj, consulta)) {
                return Resultado(
                    TipoResultado.INSTRUCCION, EstadoMl.BUSQUEDA_DISTINTA, fraseId = "ml_resultados_otro_simple",
                    explicacionId = "ml_buscar_objetivo", nodoId = buscador.id, caja = buscador.caja,
                    plantillaId = "ml_resultados_otro", valores = valores(obj) + ("consulta" to consulta.lowercase()),
                    cajaBuscador = buscador.caja
                )
            }
            return instruccion(EstadoMl.RESULTADOS, "ml_resultados_producto", primerProducto(precios, nodos, obj), nodos, obj,
                plantilla = "ml_resultados_objetivo")
        }

        // 7. Resultados sin buscador legible: 2+ títulos que hablan del objetivo y 2+ precios
        if (obj.isNotBlank() && precios.size >= 2 && nodos.count { it.texto.isNotBlank() && Objetivo.coincide(obj, it.texto) } >= 2 &&
            textos.none { it == PLACEHOLDER }) {
            return instruccion(EstadoMl.RESULTADOS, "ml_resultados_producto", primerProducto(precios, nodos, obj), nodos, obj,
                plantilla = "ml_resultados_objetivo")
        }

        // 8. Inicio: el buscador con el placeholder "Buscar en Mercado Libre"
        buscar(nodos, PLACEHOLDER)?.let {
            return instruccion(EstadoMl.INICIO, "ml_inicio_buscar", it, nodos, obj, plantilla = "ml_buscar_objetivo")
        }

        // 9. Resultados por descarte: muchos precios y "vendidos" o "cuotas"
        if (precios.size >= 3 && textos.any { it.contains("vendido") || it.contains("cuotas") }) {
            return instruccion(EstadoMl.RESULTADOS, "ml_resultados_producto", precios.first(), nodos, obj, plantilla = "ml_resultados_objetivo")
        }

        return sinResolver()
    }

    fun esPantallaDePago(nodos: List<Nodo>, textos: List<String> = nodos.map { normalizar(it.todo) }): Boolean =
        textos.any { t -> TEXTOS_PAGO.any { t.contains(it) } } ||
            nodos.any { n -> n.editable && CAMPOS_TARJETA.containsMatchIn(normalizar("${n.idVista} ${n.pista} ${n.descripcion}")) }

    private fun zonasDePago(nodos: List<Nodo>): List<Caja> = nodos.filter { n ->
        val t = normalizar(n.todo)
        !n.caja.vacia && (ZONAS_PAGO.any { t.contains(it) } || PRECIO.containsMatchIn(n.todo))
    }.map { it.caja }

    private fun contarSenales(textos: List<String>): Int {
        val todo = textos.joinToString(" \n ")
        return SENALES_RIESGO.count { it.containsMatchIn(todo) }
    }

    /**
     * Primera variante sin elegir: una etiqueta "Talla:" / "Color" / "Elige…" sin valor, cuando no
     * hay otra etiqueta del mismo tipo con valor ("Color: Negro") ni una opción marcada.
     * Devuelve el tipo y el nodo a marcar: la primera opción tocable debajo de la etiqueta.
     */
    private fun variantePendiente(nodos: List<Nodo>): Pair<String, Nodo>? {
        for (n in nodos) {
            val t = normalizar(n.todo).trimEnd(':', ' ')
            if (t.length > 30) continue // un título o descripción largo, no un selector
            val (clave, tipo) = VARIANTES.firstOrNull { (clave, _) -> t == clave || t.startsWith("$clave ") || t.startsWith("$clave:") } ?: continue
            if (ELEGIDA.containsMatchIn(normalizar(n.todo))) continue
            if (clave in listOf("elige", "selecciona") && t.contains(":") ) continue
            // ¿Hay otra etiqueta del mismo tipo con valor? ("Color: Negro" o "Talla elegida")
            val yaElegida = nodos.any { o ->
                val ot = normalizar(o.todo)
                (ELEGIDA.containsMatchIn(ot) && ot.startsWith(clave)) || ot.startsWith("$clave elegid") || ot.startsWith("$clave seleccionad") ||
                    (o.descripcion.isNotBlank() && normalizar(o.descripcion).let { d -> d.contains("seleccionad") && d.contains(clave) })
            }
            if (yaElegida) continue
            val opcion = nodos.firstOrNull { o ->
                o.id != n.id && (o.clicable || o.idClicable != null) && !o.caja.vacia && o.caja.arriba >= n.caja.arriba &&
                    o.caja.arriba - n.caja.abajo < 400 && normalizar(o.todo).let { it.isNotBlank() && it.length <= 25 && !PRECIO.containsMatchIn(it) &&
                        !it.contains("carrito") && !it.contains("comprar") }
            }
            return tipo to (opcion ?: n)
        }
        return null
    }

    private fun esBuscador(nodo: Nodo): Boolean {
        val nombre = normalizar("${nodo.idVista} ${nodo.pista} ${nodo.descripcion}")
        return nombre.contains("search") || nombre.contains("busca") || normalizar(nodo.texto).contains("buscar")
    }

    /** La barra de búsqueda con una consulta escrita (no el placeholder). */
    private fun buscadorConConsulta(nodos: List<Nodo>): Nodo? = nodos.firstOrNull { n ->
        val texto = normalizar(n.texto)
        texto.isNotBlank() && texto != PLACEHOLDER && !texto.startsWith("buscar en") && texto.length <= 60 &&
            normalizar("${n.idVista} ${n.pista} ${n.descripcion}").let { it.contains("search") || it.contains("busca") }
    }

    /** El primer producto: la tarjeta cuyo título habla del objetivo, o la del primer precio. */
    private fun primerProducto(precios: List<Nodo>, nodos: List<Nodo>, obj: String): Nodo {
        if (obj.isNotBlank()) {
            nodos.firstOrNull { it.texto.length > 8 && it.idClicable != null && !esBuscador(it) && Objetivo.coincide(obj, it.texto) }?.let { return it }
        }
        return precios.first()
    }

    /** Primer nodo que contiene la frase (prefiere los tocables). */
    private fun buscar(nodos: List<Nodo>, frase: String): Nodo? {
        val candidatos = nodos.filter { normalizar(it.todo).contains(frase) }
        return candidatos.firstOrNull { it.clicable } ?: candidatos.firstOrNull { it.idClicable != null } ?: candidatos.firstOrNull()
    }

    /** Si el nodo no es tocable, se marca su ancestro tocable (la tarjeta completa del producto, por ejemplo). */
    private fun objetivoDe(nodo: Nodo, nodos: List<Nodo>): Nodo =
        if (nodo.clicable || nodo.idClicable == null) nodo else nodos.firstOrNull { it.id == nodo.idClicable } ?: nodo

    private fun valores(obj: String) = mapOf("objetivo" to obj, "el_objetivo" to Objetivo.conArticulo(obj))

    private fun instruccion(
        estado: EstadoMl, fraseId: String, nodo: Nodo, nodos: List<Nodo>, obj: String,
        plantilla: String? = null, explicacion: String = "${fraseId}_explicacion"
    ): Resultado {
        val destino = objetivoDe(nodo, nodos)
        val conObjetivo = plantilla != null && obj.isNotBlank()
        return Resultado(
            TipoResultado.INSTRUCCION, estado, fraseId = fraseId, explicacionId = explicacion,
            nodoId = destino.id, caja = destino.caja,
            plantillaId = if (conObjetivo) plantilla else null, valores = if (conObjetivo) valores(obj) else emptyMap()
        )
    }

    private fun sinResolver() = Resultado(TipoResultado.SIN_RESOLVER, EstadoMl.DESCONOCIDO)

    /** Frase de la pausa de pago (la misma de la tienda real web). */
    const val FRASE_PAUSA = "real_pago"
    /** Las 3 reglas que acompañan a una alerta de estafa. */
    val REGLAS = listOf("regla_no_transfieras", "regla_no_claves", "regla_familiar")
}
