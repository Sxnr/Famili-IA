package cl.pasoapaso.app.reglas

/**
 * La ficha de un producto de Mercado Libre, en Kotlin puro: lee las variantes (talla, color…),
 * reconoce lo que la persona YA eligió y decide el siguiente paso. Nunca marca algo fuera del
 * producto (barra de abajo, barra de arriba, publicidad).
 */
object Ficha {

    /** Un selector de variante: "Talla: Elige", "Color y Diseño: Negro". */
    data class Variante(
        val tipo: String,          // talla, color, capacidad, tamano, modelo, opcion
        val etiqueta: Nodo,
        val valor: String?,        // lo elegido ("43", "Negro") o null si falta
        val opciones: List<Nodo>   // opciones tocables a la vista
    ) {
        val elegida: Boolean get() = valor != null
    }

    /** Etiquetas reconocidas (normalizadas) → tipo. El orden es la prioridad: TALLA primero. */
    private val ETIQUETAS = listOf(
        Regex("^(talla|numero|tamano del calzado)\\b") to "talla",
        Regex("^colou?r( y diseno)?\\b|^diseno\\b") to "color",
        Regex("^capacidad\\b|^memoria interna\\b|^almacenamiento\\b") to "capacidad",
        Regex("^tamano\\b|^medida\\b") to "tamano",
        Regex("^modelo\\b|^version\\b") to "modelo"
    )
    private val PRIORIDAD = listOf("talla", "color", "capacidad", "tamano", "modelo", "opcion")

    /** Valores que significan "todavía no se elige". */
    private val SIN_VALOR = Regex("^(elige|elegir|selecciona|seleccionar|seleccione|escoge|ninguna?)\\b.*|^-+$|^$")
    private val MARCADO = Regex("seleccionad[oa]|elegid[oa]|marcad[oa]|\\bselected\\b|\\bchecked\\b")

    /** "43", "43 CL", "43 / 43 CL", "38,5", "10 US", "M", "XL". */
    private val OPCION_TALLA = Regex(
        "^(\\d{1,2}([.,]5)?( ?(cl|us|ar|br|eu|mx|uk))?( ?/ ?\\d{1,2}([.,]5)?( ?(cl|us|ar|br|eu|mx|uk))?)?|xxs|xs|s|m|l|xl|xxl|xxxl|\\dxl|unica|talla unica)$"
    )

    /** La barra de abajo de Mercado Libre y los íconos de arriba: nunca se resaltan. */
    private val NAVEGACION_ABAJO = Regex("^(inicio|categorias|carrito|videos|mas|mis compras|notificaciones|favoritos|ofertas|menu)( \\(\\d+\\))?$")
    private val NAVEGACION_ARRIBA = Regex("^(volver|atras|navegar hacia arriba|buscar|compartir( producto)?|(compartir por )?whatsapp|carrito( \\(\\d+\\))?|mas opciones|favoritos?|agregar a favoritos|menu)$")
    private val PUBLICIDAD = Regex("publicidad|anuncio|banner|patrocinado")

    private val ROPA_O_CALZADO = listOf(
        "zapatill", "zapato", "bota", "botin", "sandalia", "chala", "pantufla", "pantalon", "jean", "polera", "camisa", "camiseta",
        "chaqueta", "poleron", "vestido", "falda", "short", "calza", "buzo", "parka", "abrigo", "ropa", "calcetin", "sweater",
        "chaleco", "blusa", "traje", "bikini", "pijama", "uniforme", "calzado", "botas"
    )

    fun esOpcionTalla(texto: String): Boolean = OPCION_TALLA.matches(normalizar(texto).trim())

    /** "43 / 43 CL" → "43"; "M" → "M". */
    fun valorTalla(texto: String): String = texto.trim().substringBefore(" /").substringBefore("/").trim()

    fun esRopaOCalzado(objetivo: String): Boolean {
        val o = normalizar(objetivo)
        return o.isNotBlank() && ROPA_O_CALZADO.any { o.contains(it) }
    }

    /** ¿Es parte de la navegación de Mercado Libre o publicidad (y no del producto)? */
    fun esNavegacion(n: Nodo, nodos: List<Nodo>): Boolean {
        val alto = nodos.filter { it.visible }.maxOfOrNull { it.caja.abajo }?.coerceAtLeast(1) ?: return false
        val t = normalizar(n.todo).trim()
        if (PUBLICIDAD.containsMatchIn(t)) return true
        val id = n.idVista.lowercase()
        if (id.contains("bottom_nav") || id.contains("navigation_bar") || id.contains("tab_bar") || id.contains("toolbar")) return true
        if (n.caja.arriba >= alto * 0.82 && NAVEGACION_ABAJO.matches(t)) return true
        if (n.caja.abajo <= alto * 0.16 && NAVEGACION_ARRIBA.matches(t)) return true
        return false
    }

    /** El título del producto: el texto largo de arriba (sin "$"). Sirve para la memoria de la sesión. */
    fun titulo(nodos: List<Nodo>): String? {
        val visibles = nodos.filter { it.visible }
        val alto = visibles.maxOfOrNull { it.caja.abajo } ?: return null
        return visibles.firstOrNull { n ->
            val t = n.texto.trim()
            t.length in 15..140 && !t.contains("$") && n.caja.arriba < alto * 0.55 && !Regex("\\d+ ?/ ?\\d+").matches(t) &&
                !normalizar(t).startsWith("nuevo |") && !esNavegacion(n, nodos)
        }?.texto?.trim()
    }

    /**
     * Lee las variantes visibles: "Etiqueta: Valor" en un nodo, o la etiqueta y el valor en dos
     * nodos de la misma fila. Elegida si tiene valor real, si una opción está marcada (isSelected,
     * isChecked o "seleccionado") o si la persona la tocó en esta ficha ([memoria]: tipo → texto).
     */
    fun leerVariantes(nodos: List<Nodo>, memoria: Map<String, String> = emptyMap()): List<Variante> {
        val visibles = nodos.filter { it.visible && !it.caja.vacia }
        val etiquetas = ArrayList<Triple<Nodo, String, String?>>() // nodo, tipo, valor escrito
        for ((i, n) in visibles.withIndex()) {
            val t = normalizar(n.todo).trim()
            if (t.isBlank() || t.length > 40) continue
            val antes = t.substringBefore(':').trim()
            val tipo = ETIQUETAS.firstOrNull { (r, _) -> r.containsMatchIn(antes) && antes.length <= 26 }?.second ?: continue
            // Una opción ("43") o un título no son etiquetas: la etiqueta tiene ":" o es casi solo la palabra
            val tieneDosPuntos = t.contains(':')
            if (!tieneDosPuntos && antes.split(' ').size > 3) continue
            if (n.clicable && !tieneDosPuntos && esOpcionTalla(t)) continue
            if (etiquetas.any { it.second == tipo }) continue
            var valor: String? = if (tieneDosPuntos) n.todo.substringAfter(':').trim() else null
            if (valor.isNullOrBlank()) {
                // Valor en el nodo siguiente de la misma fila ("Color y Diseño:" + "Negro")
                val siguiente = visibles.getOrNull(i + 1)
                if (siguiente != null && mismaFila(n, siguiente) && !siguiente.clicable && siguiente.idClicable == n.idClicable &&
                    siguiente.todo.length <= 30 && !siguiente.todo.contains("$")) valor = siguiente.todo.trim()
            }
            if (valor != null && SIN_VALOR.matches(normalizar(valor))) valor = null
            etiquetas += Triple(n, tipo, valor?.takeIf { it.isNotBlank() })
        }
        return etiquetas.mapIndexed { i, (etiqueta, tipo, escrito) ->
            val limite = etiquetas.getOrNull(i + 1)?.first?.caja?.arriba ?: (etiqueta.caja.abajo + 700)
            val opciones = opcionesDe(etiqueta, tipo, limite, visibles, nodos)
            val marcada = opciones.firstOrNull { it.seleccionado || MARCADO.containsMatchIn(normalizar("${it.descripcion} ${it.estado}")) }
            val valor = escrito
                ?: marcada?.let { limpiarOpcion(it, tipo) }
                ?: memoria[tipo]
            Variante(tipo, etiqueta, valor, opciones)
        }
    }

    private fun mismaFila(a: Nodo, b: Nodo): Boolean {
        val centro = (b.caja.arriba + b.caja.abajo) / 2
        return centro in a.caja.arriba - 10..a.caja.abajo + 10 && b.caja.izquierda >= a.caja.izquierda
    }

    private fun limpiarOpcion(n: Nodo, tipo: String): String {
        val texto = n.texto.ifBlank { n.descripcion }.replace(MARCADO, "").replace(Regex("[,.]\\s*$"), "").trim()
        return if (tipo == "talla") valorTalla(texto) else texto
    }

    /** Opciones tocables debajo de la etiqueta (y antes de la siguiente). Para la talla: solo tallas. */
    private fun opcionesDe(etiqueta: Nodo, tipo: String, limite: Int, visibles: List<Nodo>, nodos: List<Nodo>): List<Nodo> =
        visibles.filter { o ->
            o.id != etiqueta.id && (o.clicable || o.idClicable != null && o.idClicable != etiqueta.idClicable) &&
                o.caja.arriba >= etiqueta.caja.arriba - 5 && o.caja.arriba < limite && o.caja.arriba - etiqueta.caja.abajo < 600 &&
                !esNavegacion(o, nodos) && normalizar(o.todo).let { t ->
                    t.isNotBlank() && t.length <= 30 && !t.contains("$") && !t.contains("carrito") && !t.contains("comprar") &&
                        (tipo != "talla" || esOpcionTalla(o.texto.ifBlank { o.descripcion }.replace(MARCADO, "").trim().trimEnd(',', '.')))
                } && !(o.caja.arriba < etiqueta.caja.abajo && !mismaFila(etiqueta, o))
        }.distinctBy { it.idClicable ?: it.id }

    /** Unión de las cajas (el grupo de opciones). */
    fun union(cajas: List<Caja>): Caja? = if (cajas.isEmpty()) null else
        Caja(cajas.minOf { it.izquierda }, cajas.minOf { it.arriba }, cajas.maxOf { it.derecha }, cajas.maxOf { it.abajo })

    /** "Elegiste talla 43, color Negro" → "talla 43, color Negro". */
    fun resumen(variantes: List<Variante>): String = variantes.filter { it.elegida }
        .sortedBy { PRIORIDAD.indexOf(it.tipo) }
        .joinToString(", ") { "${nombre(it.tipo)} ${it.valor}" }

    private fun nombre(tipo: String) = when (tipo) { "tamano" -> "tamaño"; "opcion" -> "opción"; else -> tipo }

    /** Lo que se ve de la tienda o el vendedor ("Tienda oficial Lippi", "Vendedor verificado"). */
    fun vendedor(nodos: List<Nodo>): String? = nodos.filter { it.visible }.map { it.todo.trim() }
        .filter { t -> normalizar(t).let { it.contains("tienda oficial") || it.contains("verificado") || it.contains("mercadolider") || it.contains("mercadolíder") } }
        .filter { it.length <= 60 }.distinct().take(2).joinToString(", ").ifBlank { null }

    /**
     * El siguiente paso en la ficha, cada vez que se toca AYUDA:
     *  1. ¿Falta una variante? (talla primero) → pedirla, resaltando el GRUPO de opciones.
     *  2. Todo elegido → confirmar y avanzar: "Elegiste talla 43, color Negro. Si está bien, toca
     *     Agregar al carrito." (Comprar ahora solo si es lo único a la vista).
     *  3. Sin botones ni tallas a la vista → "Bajar por mí".
     */
    fun evaluar(nodos: List<Nodo>, objetivo: String, memoria: Map<String, String>): Resultado {
        val visibles = nodos.filter { it.visible }
        val variantes = leerVariantes(nodos, memoria)
        val tallas = variantes.firstOrNull { it.tipo == "talla" }
        val opcionesTalla = tallas?.opciones.orEmpty()
        val cajaTallas = union(opcionesTalla.map { it.caja })
        val titulo = titulo(nodos)
        val base = Resultado(TipoResultado.INSTRUCCION, EstadoMl.PRODUCTO_VARIANTE, cajaTallas = cajaTallas,
            opcionesTalla = opcionesTalla.map { it.caja }, titulo = titulo, resumen = resumen(variantes))

        // 1. Falta una variante (talla primero)
        val pendiente = variantes.filter { !it.elegida }.minByOrNull { PRIORIDAD.indexOf(it.tipo) }
        if (pendiente != null) {
            if (pendiente.opciones.isEmpty()) return bajar(base, nodos, if (pendiente.tipo == "talla") "ml_tallas_abajo" else "ml_producto_bajar")
            val grupo = union(pendiente.opciones.map { it.caja })!!
            val primera = pendiente.opciones.first()
            if (pendiente.tipo == "talla") {
                return if (pendiente.opciones.size == 1) base.copy(
                    fraseId = "ml_toca_talla", explicacionId = "ml_elegir_explicacion", nodoId = primera.id, caja = primera.caja,
                    plantillaId = "ml_talla_unica", valores = mapOf("talla" to valorTalla(primera.texto.ifBlank { primera.descripcion })),
                    accion = Accion.ELEGIR_VARIANTE
                ) else base.copy(fraseId = "ml_toca_talla", explicacionId = "ml_elegir_explicacion", nodoId = primera.id, caja = grupo,
                    accion = Accion.ELEGIR_VARIANTE)
            }
            return base.copy(fraseId = "ml_elegir_${pendiente.tipo}", explicacionId = "ml_elegir_explicacion", nodoId = primera.id,
                caja = grupo, accion = Accion.ELEGIR_VARIANTE)
        }

        // Ropa o calzado sin la talla a la vista: está más abajo
        val agregar = boton(visibles, nodos, "agregar al carrito")
        val comprar = boton(visibles, nodos, "comprar ahora")
        if (tallas == null && esRopaOCalzado(objetivo) && agregar == null && comprar == null) return bajar(base, nodos, "ml_tallas_abajo")

        // 2. Todo elegido → confirmar y avanzar (Agregar al carrito antes que Comprar ahora)
        val destino = agregar ?: comprar ?: return bajar(base, nodos, if (tallas == null) "ml_tallas_abajo" else "ml_producto_bajar")
        val esAgregar = destino === agregar
        val resumen = resumen(variantes)
        val fraseFija = if (esAgregar) "ml_producto_agregar" else "ml_producto_comprar"
        return base.copy(
            estado = EstadoMl.PRODUCTO_LISTO, fraseId = fraseFija, explicacionId = "${fraseFija}_explicacion",
            nodoId = destino.id, caja = destino.caja, accion = Accion.TOCAR,
            plantillaId = if (resumen.isNotBlank()) (if (esAgregar) "ml_confirmar_agregar" else "ml_confirmar_comprar") else null,
            valores = if (resumen.isNotBlank()) mapOf("elegido" to resumen) else emptyMap()
        )
    }

    private fun bajar(base: Resultado, nodos: List<Nodo>, frase: String): Resultado {
        val desplazable = MotorReglas.principalDesplazable(nodos.filter { it.visible })
        return base.copy(estado = EstadoMl.PRODUCTO_BAJAR, fraseId = frase, explicacionId = "ml_bajar_explicacion",
            nodoId = desplazable?.id, caja = null, accion = Accion.BAJAR)
    }

    /** El botón (tocable, visible y del producto, no de la barra de abajo). */
    private fun boton(visibles: List<Nodo>, nodos: List<Nodo>, frase: String): Nodo? {
        val candidatos = visibles.filter { normalizar(it.todo).contains(frase) && !esNavegacion(it, nodos) }
        val n = candidatos.firstOrNull { it.clicable } ?: candidatos.firstOrNull { it.idClicable != null } ?: candidatos.firstOrNull() ?: return null
        return if (n.clicable || n.idClicable == null) n else nodos.firstOrNull { it.id == n.idClicable && it.visible } ?: n
    }

    /** ¿El nodo corresponde a lo que dice la frase? ("talla" → una talla; "Agregar al carrito" → ese botón). */
    fun coincideConFrase(frase: String, nodo: Nodo, nodos: List<Nodo>): Boolean {
        val f = normalizar(frase)
        val t = normalizar(nodo.todo) + " " + nodos.filter { it.idClicable == nodo.id }.joinToString(" ") { normalizar(it.todo) }
        return when {
            f.contains("agregar al carrito") -> t.contains("agregar al carrito")
            f.contains("comprar ahora") -> t.contains("comprar ahora")
            f.contains("talla") -> esOpcionTalla(nodo.texto.ifBlank { nodo.descripcion }) || t.contains("talla")
            else -> true
        }
    }
}
