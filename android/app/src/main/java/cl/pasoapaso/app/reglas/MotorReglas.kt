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
    private val SOLO_PESOS = Regex("^\\$\\s*$")
    private val CIFRA = Regex("^\\d{1,3}(\\.\\d{3})+$|^\\d{3,7}$")
    const val PLACEHOLDER = "buscar en mercado libre"

    /** Señales de una lista de resultados (cada una cuenta una vez). */
    private val SENALES_RESULTADOS = listOf(
        Regex("\\bvendidos?\\b"), Regex("\\bcuotas?\\b"), Regex("^oferta|\\boferta\\b|% off"), Regex("envio gratis"),
        Regex("llega gratis|llega (manana|hoy|el)"), Regex("^filtr(os|ar)"), Regex("^genero$|^talla$|^marca$|^ordenar"),
        Regex("resultados?$")
    )
    /** Señales de la ficha de un producto. */
    private val SENALES_FICHA = listOf(
        Regex("color y diseno"), Regex("^talla\\s*:"), Regex("medios de pago"), Regex("cashback"), Regex("mercado credito"),
        Regex("tienda oficial"), Regex("^\\d{1,2} ?/ ?\\d{1,2}$"), Regex("^compartir$|compartir producto"), Regex("^nuevo \\| \\+?\\d"),
        Regex("devolucion gratis|compra protegida"), Regex("^descripcion$|caracteristicas del producto"), Regex("^stock disponible|^cantidad")
    )

    /** Selectores de variantes: etiqueta normalizada → id de frase (ml_elegir_<id>). */
    private val VARIANTES = listOf(
        "talla" to "talla", "color" to "color", "capacidad" to "capacidad", "tamano" to "tamano",
        "modelo" to "modelo", "elige" to "opcion", "selecciona" to "opcion"
    )
    /** "Talla: 40", "Color: Negro", "Capacidad: 128 GB" → ya elegida. "Talla:" sola → pendiente. */
    private val ELEGIDA = Regex("^(talla|color( y diseno)?|capacidad|tamano|modelo)\\s*:\\s*\\S")

    fun evaluar(nodos: List<Nodo>, peticion: Peticion, objetivo: String = ""): Resultado {
        val visibles = nodos.filter { it.visible }
        val textos = visibles.map { normalizar(it.todo) }
        val obj = Objetivo.limpio(objetivo)

        // 1. Pago real: nunca se analiza (aunque la persona pregunte otra cosa)
        if (esPantallaDePago(visibles, textos)) {
            return Resultado(TipoResultado.PAUSA_PAGO, EstadoMl.PAGO, fraseId = FRASE_PAUSA, evitar = zonasDePago(visibles), accion = Accion.NINGUNA)
        }

        // 2. Estafa: con "¿Esto es seguro?" basta UNA señal; si no, hacen falta dos distintas
        val senales = contarSenales(textos)
        if (senales >= (if (peticion == Peticion.SEGURIDAD) 1 else 2)) {
            return Resultado(TipoResultado.ALERTA_ESTAFA, EstadoMl.SOSPECHOSO, fraseId = "ml_alerta_estafa", frasesExtra = REGLAS, accion = Accion.NINGUNA)
        }
        if (peticion == Peticion.SEGURIDAD) return sinResolver() // sin señales: lo decide la capa 2

        // 3. Escribiendo la búsqueda (campo con foco)
        visibles.firstOrNull { it.editable && it.enfocado && esBuscador(it) }?.let {
            return instruccion(EstadoMl.ESCRIBIENDO, "ml_escribir_busqueda", it, nodos, obj, plantilla = "ml_escribir_objetivo", accion = Accion.ESCRIBIR)
        }

        val agregar = buscar(visibles, "agregar al carrito")
        val comprarAhora = buscar(visibles, "comprar ahora")

        // 4. Carrito: "Carrito" + "Continuar" (y no es la página de un producto)
        val continuar = buscar(visibles, "continuar")
        if (continuar != null && agregar == null && textos.any { it.contains("carrito") }) {
            return instruccion(EstadoMl.CARRITO, "ml_carrito_continuar", continuar, nodos, obj)
        }

        val precios = cantidadDePrecios(visibles)
        val anchoPantalla = visibles.maxOfOrNull { it.caja.derecha }?.coerceAtLeast(1) ?: 1
        // Varios botones de carrito pequeños = una lista de resultados, no la ficha
        val carritosChicos = visibles.count { normalizar(it.todo).contains("agregar al carrito") && it.caja.ancho < anchoPantalla * 0.45 } >= 2
        val senalesResultados = SENALES_RESULTADOS.count { r -> textos.any { r.containsMatchIn(it) } } + (if (carritosChicos) 1 else 0)
        val senalesFicha = SENALES_FICHA.count { r -> textos.any { r.containsMatchIn(it) } }

        // 5. Producto con el botón a la vista: primero las variantes sin elegir, después Agregar al carrito
        if ((agregar != null || comprarAhora != null) && !carritosChicos) {
            variantePendiente(visibles)?.let { (tipo, nodo) ->
                return instruccion(EstadoMl.PRODUCTO_VARIANTE, "ml_elegir_$tipo", nodo, nodos, obj, explicacion = "ml_elegir_explicacion",
                    accion = Accion.ELEGIR_VARIANTE)
            }
            return if (agregar != null) instruccion(EstadoMl.PRODUCTO_LISTO, "ml_producto_agregar", agregar, nodos, obj)
            else instruccion(EstadoMl.PRODUCTO_LISTO, "ml_producto_comprar", comprarAhora!!, nodos, obj)
        }

        // 6. Resultados ANTES que inicio: el buscador tiene la consulta (o coincide con el objetivo),
        //    o la pantalla tiene 3+ señales de lista. Nunca se confunde con el inicio.
        val buscador = buscadorConConsulta(visibles, obj)
        val esFicha = !carritosChicos && ((senalesFicha >= 2 && precios in 1..3) || senalesFicha >= 4)
        if (!esFicha && buscador != null && (precios >= 2 || senalesResultados >= 2 || (obj.isNotBlank() && Objetivo.coincide(obj, consultaDe(buscador))))) {
            val consulta = consultaDe(buscador)
            if (obj.isNotBlank() && !Objetivo.coincide(obj, consulta)) {
                return Resultado(
                    TipoResultado.INSTRUCCION, EstadoMl.BUSQUEDA_DISTINTA, fraseId = "ml_resultados_otro_simple",
                    explicacionId = "ml_buscar_objetivo", nodoId = buscador.id, caja = buscador.caja,
                    plantillaId = "ml_resultados_otro", valores = valores(obj) + ("consulta" to consulta.lowercase()),
                    cajaBuscador = buscador.caja, accion = Accion.ESCRIBIR
                )
            }
            return resultados(visibles, nodos, obj)
        }
        if (!esFicha && senalesResultados >= 3 && precios >= 1) return resultados(visibles, nodos, obj)

        // 7. Resultados sin buscador legible: 2+ títulos que hablan del objetivo y 2+ precios
        if (!esFicha && obj.isNotBlank() && precios >= 2 && visibles.count { it.texto.isNotBlank() && Objetivo.coincide(obj, it.texto) } >= 2 &&
            textos.none { it == PLACEHOLDER }) {
            return resultados(visibles, nodos, obj)
        }

        // 8. Ficha con los botones fuera de la pantalla: una variante visible sin elegir, o "baja un poco"
        if (esFicha) {
            variantePendiente(visibles)?.let { (tipo, nodo) ->
                return instruccion(EstadoMl.PRODUCTO_VARIANTE, "ml_elegir_$tipo", nodo, nodos, obj, explicacion = "ml_elegir_explicacion",
                    accion = Accion.ELEGIR_VARIANTE)
            }
            val desplazable = principalDesplazable(visibles)
            return Resultado(TipoResultado.INSTRUCCION, EstadoMl.PRODUCTO_BAJAR, fraseId = "ml_producto_bajar",
                explicacionId = "ml_bajar_explicacion", nodoId = desplazable?.id, caja = null, accion = Accion.BAJAR)
        }

        // 9. Inicio: el buscador con el placeholder "Buscar en Mercado Libre" y sin lista de resultados
        if (senalesResultados < 3) buscarPlaceholder(visibles)?.let {
            return instruccion(EstadoMl.INICIO, "ml_inicio_buscar", it, nodos, obj, plantilla = "ml_buscar_objetivo")
        }

        // 10. Resultados por descarte: muchos precios y "vendidos" o "cuotas"
        if (precios >= 3 && senalesResultados >= 1) return resultados(visibles, nodos, obj)

        return sinResolver()
    }

    private fun resultados(visibles: List<Nodo>, nodos: List<Nodo>, obj: String): Resultado =
        instruccion(EstadoMl.RESULTADOS, "ml_resultados_producto", primerProducto(visibles, obj), nodos, obj, plantilla = "ml_resultados_objetivo")

    /**
     * Cuántos precios hay: "$ 37.990" en un nodo, "$" seguido de "37.990" en el nodo siguiente,
     * o una descripción con "pesos" ("37990 pesos").
     */
    fun cantidadDePrecios(nodos: List<Nodo>): Int = indicesDePrecios(nodos).size

    private fun indicesDePrecios(nodos: List<Nodo>): List<Int> = nodos.indices.filter { i ->
        val n = nodos[i]
        PRECIO.containsMatchIn(n.todo) ||
            Regex("\\d.*\\bpesos\\b").containsMatchIn(normalizar(n.descripcion)) ||
            (SOLO_PESOS.matches(n.texto.trim()) && i + 1 < nodos.size && CIFRA.matches(nodos[i + 1].texto.trim()))
    }

    /** Hay contenido fuera de la pantalla (más abajo) o una lista desplazable. */
    fun hayMasAbajo(nodos: List<Nodo>): Boolean {
        val visibles = nodos.filter { it.visible && !it.caja.vacia }
        val fondo = visibles.maxOfOrNull { it.caja.abajo } ?: 0
        return nodos.any { !it.visible && it.caja.arriba >= fondo - 10 && it.todo.isNotBlank() } || nodos.any { it.desplazable && it.visible }
    }

    /** La lista o página desplazable más grande que se ve. */
    fun principalDesplazable(nodos: List<Nodo>): Nodo? =
        nodos.filter { it.desplazable && it.visible && !it.caja.vacia }.maxByOrNull { it.caja.ancho.toLong() * it.caja.alto }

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

    /** Lo escrito en la barra de búsqueda: el texto, o la descripción si el texto está vacío. */
    private fun consultaDe(n: Nodo): String =
        listOf(n.texto, n.descripcion).map { it.trim() }.firstOrNull { it.isNotBlank() && !esPlaceholder(it) }.orEmpty()

    private fun esPlaceholder(texto: String): Boolean = normalizar(texto).let { it == PLACEHOLDER || it.startsWith("buscar en") || it == "buscar" }

    /**
     * La barra de búsqueda con una consulta escrita (no el placeholder). Se reconoce por su id,
     * pista o descripción ("search", "busca"), o porque está arriba y su texto coincide con el objetivo.
     */
    private fun buscadorConConsulta(nodos: List<Nodo>, obj: String): Nodo? {
        val alto = nodos.maxOfOrNull { it.caja.abajo }?.coerceAtLeast(1) ?: 1
        return nodos.firstOrNull { n ->
            val consulta = consultaDe(n)
            consulta.isNotBlank() && consulta.length <= 60 &&
                normalizar("${n.idVista} ${n.pista} ${n.descripcion}").let { it.contains("search") || it.contains("busca") }
        } ?: if (obj.isNotBlank()) nodos.firstOrNull { n ->
            val consulta = consultaDe(n)
            n.caja.arriba < alto * 0.18 && consulta.isNotBlank() && consulta.length <= 40 && Objetivo.coincide(obj, consulta) &&
                Objetivo.palabras(consulta).size <= Objetivo.palabras(obj).size + 2
        } else null
    }

    /** El placeholder del inicio, visible como texto (no solo como pista de un campo con texto). */
    private fun buscarPlaceholder(nodos: List<Nodo>): Nodo? {
        val candidatos = nodos.filter { n ->
            normalizar(n.texto).contains(PLACEHOLDER) || (n.texto.isBlank() && normalizar("${n.descripcion} ${n.pista}").contains(PLACEHOLDER))
        }
        return candidatos.firstOrNull { it.clicable } ?: candidatos.firstOrNull { it.idClicable != null } ?: candidatos.firstOrNull()
    }

    /** El primer producto: la tarjeta cuyo título habla del objetivo, o la del primer precio. */
    private fun primerProducto(visibles: List<Nodo>, obj: String): Nodo {
        val alto = visibles.maxOfOrNull { it.caja.abajo } ?: 0
        if (obj.isNotBlank()) {
            visibles.firstOrNull { it.texto.length > 8 && it.idClicable != null && !esBuscador(it) && it.caja.arriba > alto * 0.12 &&
                Objetivo.coincide(obj, it.texto) }?.let { return it }
        }
        val i = indicesDePrecios(visibles).firstOrNull()
        return if (i != null) visibles[i] else visibles.first()
    }

    /** Primer nodo que contiene la frase (prefiere los tocables). */
    private fun buscar(nodos: List<Nodo>, frase: String): Nodo? {
        val candidatos = nodos.filter { normalizar(it.todo).contains(frase) }
        return candidatos.firstOrNull { it.clicable } ?: candidatos.firstOrNull { it.idClicable != null } ?: candidatos.firstOrNull()
    }

    /** Si el nodo no es tocable, se marca su ancestro tocable (la tarjeta completa del producto, por ejemplo). */
    private fun objetivoDe(nodo: Nodo, nodos: List<Nodo>): Nodo =
        if (nodo.clicable || nodo.idClicable == null) nodo else nodos.firstOrNull { it.id == nodo.idClicable && it.visible } ?: nodo

    private fun valores(obj: String) = mapOf("objetivo" to obj, "el_objetivo" to Objetivo.conArticulo(obj))

    private fun instruccion(
        estado: EstadoMl, fraseId: String, nodo: Nodo, nodos: List<Nodo>, obj: String,
        plantilla: String? = null, explicacion: String = "${fraseId}_explicacion", accion: Accion = Accion.TOCAR
    ): Resultado {
        val destino = objetivoDe(nodo, nodos)
        val conObjetivo = plantilla != null && obj.isNotBlank()
        return Resultado(
            TipoResultado.INSTRUCCION, estado, fraseId = fraseId, explicacionId = explicacion,
            nodoId = destino.id, caja = destino.caja,
            plantillaId = if (conObjetivo) plantilla else null, valores = if (conObjetivo) valores(obj) else emptyMap(),
            accion = accion
        )
    }

    private fun sinResolver() = Resultado(TipoResultado.SIN_RESOLVER, EstadoMl.DESCONOCIDO, accion = Accion.NINGUNA)

    /** Frase de la pausa de pago (la misma de la tienda real web). */
    const val FRASE_PAUSA = "real_pago"
    /** Las 3 reglas que acompañan a una alerta de estafa. */
    val REGLAS = listOf("regla_no_transfieras", "regla_no_claves", "regla_familiar")
}
