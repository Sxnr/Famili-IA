package cl.pasoapaso.app.reglas

/**
 * La ficha de un producto de Mercado Libre, en Kotlin puro.
 *
 * Primero divide la pantalla en BLOQUES por sus etiquetas y su posición vertical (talla, color,
 * cantidad, compra, precio, otros). Cada nodo pertenece a UN solo bloque y nada se cruza: los
 * números de la cantidad o del precio nunca son tallas. Después lee las variantes, reconoce lo que
 * la persona YA eligió y decide el siguiente paso. Nunca marca algo fuera del producto.
 */
object Ficha {

    enum class Bloque { TALLA, COLOR, CAPACIDAD, TAMANO, MODELO, CANTIDAD, COMPRA, PRECIO, OTRO, ARRIBA }

    /** Un selector de variante: "Talla: Elige", "Color y Diseño: Negro". */
    data class Variante(
        val tipo: String,              // talla, color, capacidad, tamano, modelo
        val etiqueta: Nodo,
        val valor: String?,            // lo elegido ("43", "Negro") o null si falta
        val opciones: List<Opcion>,    // opciones tocables y DISPONIBLES a la vista
        val agotadas: Int = 0
    ) {
        val elegida: Boolean get() = valor != null
    }

    /** Una opción tocable: el nodo tocable + el texto de sus hijos ("7" + "39 CL" = "7 / 39 CL"). */
    data class Opcion(val nodo: Nodo, val texto: String) {
        val caja: Caja get() = nodo.caja
    }

    /** Etiquetas de variantes (normalizadas) → tipo. El orden es la prioridad: TALLA primero. */
    private val ETIQUETAS = listOf(
        Regex("^(talla|numero|tamano del calzado)\\b") to "talla",
        Regex("^colou?r( y diseno)?\\b|^diseno\\b") to "color",
        Regex("^capacidad\\b|^memoria interna\\b|^almacenamiento\\b") to "capacidad",
        Regex("^tamano\\b|^medida\\b") to "tamano",
        Regex("^modelo\\b|^version\\b") to "modelo"
    )
    private val PRIORIDAD = listOf("talla", "color", "capacidad", "tamano", "modelo")

    /** Otras etiquetas que cierran un bloque. */
    private val CIERRES = listOf(
        Regex("^guia de tallas") to Bloque.OTRO, Regex("^llega\\b|^recibe\\b|^envio\\b|^retira\\b|^devolucion") to Bloque.OTRO,
        Regex("^cantidad\\b") to Bloque.CANTIDAD, Regex("^comprar ahora$|^agregar al carrito$") to Bloque.COMPRA,
        Regex("^stock\\b|^ultim[oa]s? disponibles?|^vendido por|^tienda oficial|^medios de pago|^descripcion$|^caracteristicas") to Bloque.OTRO,
        Regex("cuotas|mercado credito|cashback") to Bloque.PRECIO
    )

    /** Valores que significan "todavía no se elige". */
    private val SIN_VALOR = Regex("^(elige|elegir|selecciona|seleccionar|seleccione|escoge|ninguna?)\\b.*|^-+$|^$")
    private val MARCADO = Regex("seleccionad[oa]|elegid[oa]|marcad[oa]|\\bselected\\b|\\bchecked\\b")
    private val AGOTADO = Regex("agotad[oa]|sin stock|no disponible|sin unidades")

    /**
     * Talla de calzado o ropa, con o sin equivalencia: "7", "7.5", "43", "39 CL", "7 / 39 CL",
     * "7 39 cl" (hijos unidos), "10 US", "27 cm", "XS"…"XXL", "2XL", "Única".
     */
    private const val NUM = "\\d{1,2}([.,]5)?( ?(cl|us|ar|br|eu|mx|uk|cm))?"
    private val OPCION_TALLA = Regex("^($NUM( ?/ ?| )$NUM|$NUM|xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl|unica|talla unica)$")

    /** La barra de abajo de Mercado Libre y los íconos de arriba: nunca se resaltan. */
    private val NAVEGACION_ABAJO = Regex("^(inicio|categorias|carrito|videos|mas|mis compras|notificaciones|favoritos|ofertas|menu)( \\(\\d+\\))?$")
    private val NAVEGACION_ARRIBA = Regex("^(volver|atras|navegar hacia arriba|buscar|compartir( producto)?|(compartir por )?whatsapp|carrito( \\(\\d+\\))?|mas opciones|favoritos?|agregar a favoritos|menu)$")
    private val PUBLICIDAD = Regex("publicidad|anuncio|banner|patrocinado")
    private val PRECIO = Regex("\\$\\s?\\d|^\\$$")

    private val ROPA_O_CALZADO = listOf(
        "zapatill", "zapato", "bota", "botin", "sandalia", "chala", "pantufla", "pantalon", "jean", "polera", "camisa", "camiseta",
        "chaqueta", "poleron", "vestido", "falda", "short", "calza", "buzo", "parka", "abrigo", "ropa", "calcetin", "sweater",
        "chaleco", "blusa", "traje", "bikini", "pijama", "uniforme", "calzado", "botas", "new balance", "nike", "adidas"
    )

    fun esOpcionTalla(texto: String): Boolean = OPCION_TALLA.matches(limpiarTexto(texto))

    private fun limpiarTexto(texto: String) = normalizar(texto.replace(MARCADO, "")).trim().trimEnd(',', '.').trim()

    /**
     * La talla que se dice: la chilena si viene ("7 / 39 CL" → "39"), si no el primer número o letra
     * ("43 / 43 CL" → "43", "M" → "M").
     */
    fun valorTalla(texto: String): String {
        val t = texto.replace(MARCADO, "").trim()
        Regex("(\\d{1,2}([.,]5)?) ?[cC][lL]\\b").find(t)?.let { return it.groupValues[1] }
        return t.substringBefore("/").trim().split(Regex("\\s+")).firstOrNull()?.takeIf { it.isNotBlank() } ?: t
    }

    /** Números de la opción ("9 / 41 CL" → ["9", "41"]), para buscar la talla de la persona. */
    private fun numerosDe(texto: String): List<String> =
        Regex("\\d{1,2}([.,]5)?|\\b(xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl)\\b").findAll(normalizar(texto)).map { it.value.replace(',', '.') }.toList()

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

    /* ================= Bloques ================= */

    /** El inicio de un bloque: una etiqueta y la altura donde empieza. */
    private data class Inicio(val bloque: Bloque, val tipo: String?, val nodo: Nodo)

    private fun tipoDeEtiqueta(n: Nodo): String? {
        val t = normalizar(n.todo).trim()
        if (t.isBlank() || t.length > 40) return null
        val antes = t.substringBefore(':').trim()
        val tipo = ETIQUETAS.firstOrNull { (r, _) -> r.containsMatchIn(antes) && antes.length <= 26 }?.second ?: return null
        val tieneDosPuntos = t.contains(':')
        if (!tieneDosPuntos && antes.split(' ').size > 3) return null
        if (esOpcionTalla(t)) return null
        return tipo
    }

    private fun bloqueDeTipo(tipo: String) = when (tipo) {
        "talla" -> Bloque.TALLA; "color" -> Bloque.COLOR; "capacidad" -> Bloque.CAPACIDAD; "tamano" -> Bloque.TAMANO; else -> Bloque.MODELO
    }

    /** Las etiquetas que abren bloque, de arriba hacia abajo. */
    private fun inicios(visibles: List<Nodo>): List<Inicio> {
        val lista = ArrayList<Inicio>()
        for (n in visibles.sortedBy { it.caja.arriba }) {
            val tipo = tipoDeEtiqueta(n)
            if (tipo != null) {
                if (lista.none { it.tipo == tipo }) lista += Inicio(bloqueDeTipo(tipo), tipo, n)
                continue
            }
            val t = normalizar(n.todo).trim()
            val cierre = when {
                PRECIO.containsMatchIn(n.todo) -> Bloque.PRECIO
                else -> CIERRES.firstOrNull { (r, _) -> r.containsMatchIn(t) }?.second
            } ?: continue
            // Un cierre en la MISMA fila que una etiqueta de variante ("Talla: Elige · Guía de tallas") no abre bloque
            if (lista.any { it.tipo != null && mismaFila(it.nodo, n) }) continue
            lista += Inicio(cierre, null, n)
        }
        return lista
    }

    /**
     * A qué bloque pertenece cada nodo: al de la última etiqueta que empieza a su altura o más
     * arriba (las filas cuentan por su centro). Lo que está antes de toda etiqueta es ARRIBA.
     */
    fun bloques(nodos: List<Nodo>): Map<String, Bloque> {
        val visibles = nodos.filter { it.visible && !it.caja.vacia }
        val ini = inicios(visibles)
        return visibles.associate { n ->
            val propio = ini.firstOrNull { it.nodo.id == n.id }
            if (propio != null) return@associate n.id to propio.bloque
            val centro = (n.caja.arriba + n.caja.abajo) / 2
            // Misma fila que una etiqueta (p. ej. "Cantidad:" + "1" + "(+5 disponibles)") → su bloque
            val fila = ini.firstOrNull { mismaFila(it.nodo, n) || mismaFila(n, it.nodo) }
            if (fila != null) return@associate n.id to fila.bloque
            val arriba = ini.lastOrNull { it.nodo.caja.arriba <= centro && it.nodo.caja.abajo <= centro + 4 }
            n.id to (arriba?.bloque ?: Bloque.ARRIBA)
        }
    }

    fun bloqueDe(nodo: Nodo, nodos: List<Nodo>): Bloque? = bloques(nodos)[nodo.id]

    private fun mismaFila(a: Nodo, b: Nodo): Boolean {
        val centro = (b.caja.arriba + b.caja.abajo) / 2
        return centro in a.caja.arriba - 10..a.caja.abajo + 10 && b.caja.izquierda >= a.caja.izquierda && a.caja.alto < 220
    }

    /* ================= Variantes ================= */

    /**
     * Lee las variantes visibles: "Etiqueta: Valor" en un nodo, o la etiqueta y el valor en dos
     * nodos de la misma fila. Elegida si tiene valor real, si una opción está marcada (isSelected,
     * isChecked o "seleccionado") o si la persona la tocó en esta ficha ([memoria]: tipo → texto).
     */
    fun leerVariantes(nodos: List<Nodo>, memoria: Map<String, String> = emptyMap()): List<Variante> {
        val visibles = nodos.filter { it.visible && !it.caja.vacia }
        val bloques = bloques(nodos)
        val ini = inicios(visibles).filter { it.tipo != null }
        return ini.map { inicio ->
            val etiqueta = inicio.nodo
            val tipo = inicio.tipo!!
            var valor: String? = if (etiqueta.todo.contains(':')) etiqueta.todo.substringAfter(':').trim() else null
            if (valor.isNullOrBlank()) {
                // Valor en otro nodo de la misma fila ("Color y Diseño:" + "Negro"), que no sea una opción tocable
                val i = visibles.indexOf(etiqueta)
                val siguiente = visibles.getOrNull(i + 1)
                if (siguiente != null && mismaFila(etiqueta, siguiente) && !siguiente.clicable && siguiente.idClicable == etiqueta.idClicable &&
                    siguiente.todo.length <= 30 && !siguiente.todo.contains("$")) valor = siguiente.todo.trim()
            }
            if (valor != null && SIN_VALOR.matches(normalizar(valor))) valor = null
            if (tipo == "talla" && valor != null) valor = valorTalla(valor)
            val todas = opcionesDe(etiqueta, tipo, bloqueDeTipo(tipo), visibles, nodos, bloques)
            val disponibles = todas.filter { disponible(it) }
            val marcada = disponibles.firstOrNull { it.nodo.seleccionado || MARCADO.containsMatchIn(normalizar("${it.nodo.descripcion} ${it.nodo.estado}")) }
            val elegido = valor?.takeIf { it.isNotBlank() }
                ?: marcada?.let { if (tipo == "talla") valorTalla(it.texto) else it.texto.replace(MARCADO, "").trim().trimEnd(',') }
                ?: memoria[tipo]
            Variante(tipo, etiqueta, elegido, disponibles, todas.size - disponibles.size)
        }
    }

    private fun disponible(o: Opcion): Boolean = o.nodo.habilitado && !AGOTADO.containsMatchIn(normalizar("${o.texto} ${o.nodo.descripcion} ${o.nodo.estado}"))

    /**
     * Opciones tocables del bloque de la variante. El texto de la opción es el de su nodo tocable
     * más el de sus hijos. Para la talla, solo lo que calza con una talla.
     */
    private fun opcionesDe(
        etiqueta: Nodo, tipo: String, bloque: Bloque, visibles: List<Nodo>, nodos: List<Nodo>, bloques: Map<String, Bloque>
    ): List<Opcion> {
        val duenos = LinkedHashMap<String, Nodo>()
        for (n in visibles) {
            if (n.id == etiqueta.id || esNavegacion(n, nodos)) continue
            val dueno = when {
                n.clicable -> n
                n.idClicable != null -> visibles.firstOrNull { it.id == n.idClicable } ?: continue
                else -> continue
            }
            if (dueno.id == etiqueta.id || dueno.id == etiqueta.idClicable) continue
            if (bloques[dueno.id] != bloque && bloques[n.id] != bloque) continue
            if (dueno.caja.arriba < etiqueta.caja.arriba - 5) continue
            duenos.putIfAbsent(dueno.id, dueno)
        }
        return duenos.values.mapNotNull { dueno ->
            // El texto combinado: el propio + el de los hijos que están en el mismo bloque
            val partes = (listOf(dueno) + visibles.filter { it.idClicable == dueno.id && it.id != dueno.id && bloques[it.id] == bloque })
                .map { it.texto.ifBlank { it.descripcion } }.filter { it.isNotBlank() }.distinct()
            val texto = partes.joinToString(" ").replace('\n', ' ').trim()
            val t = normalizar(texto)
            when {
                t.isBlank() || t.length > 40 || t.contains("$") || t.contains("carrito") || t.contains("comprar") -> null
                bloques[dueno.id] != bloque && partes.isEmpty() -> null
                tipo == "talla" && !esOpcionTalla(texto.replace(AGOTADO_CRUDO, "")) && !esOpcionTalla(partes.firstOrNull().orEmpty()) -> null
                else -> Opcion(dueno, if (tipo == "talla" && partes.size == 2 && !texto.contains("/")) partes.joinToString(" / ") else texto)
            }
        }.filter { o -> o.caja.alto < 400 } // una fila o grilla de botones, no un contenedor gigante
    }

    private val AGOTADO_CRUDO = Regex("(?i)agotad[oa]|sin stock|no disponible")

    /** La cantidad elegida ("Cantidad: 2", "Cantidad" + "2 unidades"). null si no se ve. */
    fun cantidad(nodos: List<Nodo>): Int? {
        val visibles = nodos.filter { it.visible }
        val bloques = bloques(nodos)
        val enBloque = visibles.filter { bloques[it.id] == Bloque.CANTIDAD }
        for (n in enBloque) {
            val t = normalizar(n.todo)
            Regex("^cantidad:? ?(\\d{1,3})\\b").find(t)?.let { return it.groupValues[1].toInt() }
        }
        return enBloque.firstNotNullOfOrNull { n -> Regex("^(\\d{1,3})( unidad(es)?| u\\.?)?$").find(normalizar(n.todo))?.groupValues?.get(1)?.toInt() }
    }

    /** Unión de las cajas (el grupo de opciones). */
    fun union(cajas: List<Caja>): Caja? = if (cajas.isEmpty()) null else
        Caja(cajas.minOf { it.izquierda }, cajas.minOf { it.arriba }, cajas.maxOf { it.derecha }, cajas.maxOf { it.abajo })

    /** "talla 43, color Negro". */
    fun resumen(variantes: List<Variante>): String = variantes.filter { it.elegida }
        .sortedBy { PRIORIDAD.indexOf(it.tipo) }
        .joinToString(", ") { "${nombre(it.tipo)} ${it.valor}" }

    private fun nombre(tipo: String) = when (tipo) { "tamano" -> "tamaño"; else -> tipo }

    /** Lo que se ve de la tienda o el vendedor ("Tienda oficial Lippi", "Vendedor verificado"). */
    fun vendedor(nodos: List<Nodo>): String? = nodos.filter { it.visible }.map { it.todo.trim() }
        .filter { t -> normalizar(t).let { it.contains("tienda oficial") || it.contains("verificado") || it.contains("mercadolider") } }
        .filter { it.length <= 60 }.distinct().take(2).joinToString(", ").ifBlank { null }

    /* ================= El paso siguiente ================= */

    /**
     * Cada vez que se toca AYUDA en la ficha:
     *  1. ¿Falta una variante? (talla primero) → pedirla, resaltando el GRUPO de tallas disponibles
     *     (o solo la talla de la persona, si la dijo).
     *  2. Ropa o calzado sin tallas a la vista → bajar (o subir, si ya se ve la cantidad o el botón).
     *  3. Todo elegido → confirmar y avanzar: "Elegiste talla 43, color Negro. Si está bien, toca
     *     Agregar al carrito." (Comprar ahora solo si es lo único). Si la cantidad no es 1, avisa.
     *  4. Sin botones a la vista → bajar.
     */
    fun evaluar(nodos: List<Nodo>, objetivo: String, memoria: Map<String, String>, tallaPersona: String? = null): Resultado {
        val visibles = nodos.filter { it.visible }
        val bloques = bloques(nodos)
        val variantes = leerVariantes(nodos, memoria)
        val tallas = variantes.firstOrNull { it.tipo == "talla" }
        val opcionesTalla = tallas?.opciones.orEmpty()
        val cajaTallas = union(opcionesTalla.map { it.caja })
        val alto = visibles.maxOfOrNull { it.caja.abajo } ?: 1
        val ancho = visibles.maxOfOrNull { it.caja.derecha } ?: 1
        val fila = cajaTallas?.let { grupo ->
            visibles.filter { it.desplazable && it.caja.alto < alto * 0.4 && it.caja.arriba <= grupo.arriba + 5 && it.caja.abajo >= grupo.abajo - 5 }
                .minByOrNull { it.caja.alto }?.caja
        }
        val precioPrincipal = visibles.filter { bloques[it.id] == Bloque.PRECIO && PRECIO.containsMatchIn(it.todo) }
            .maxByOrNull { it.caja.alto }?.caja
        val base = Resultado(TipoResultado.INSTRUCCION, EstadoMl.PRODUCTO_VARIANTE, cajaTallas = cajaTallas,
            opcionesTalla = opcionesTalla.map { it.caja }, titulo = titulo(nodos), resumen = resumen(variantes),
            filaTallas = fila, evitar = listOfNotNull(precioPrincipal))

        // 1. Falta una variante (talla primero)
        val pendiente = variantes.filter { !it.elegida }.minByOrNull { PRIORIDAD.indexOf(it.tipo) }
        if (pendiente != null) {
            if (pendiente.tipo == "talla") return pedirTalla(base, pendiente, nodos, tallaPersona, alto, ancho)
            if (pendiente.opciones.isEmpty()) return bajar(base, nodos, "ml_producto_bajar")
            val grupo = union(pendiente.opciones.map { it.caja })!!
            return base.copy(fraseId = "ml_elegir_${pendiente.tipo}", explicacionId = "ml_elegir_explicacion",
                nodoId = pendiente.opciones.first().nodo.id, caja = grupo, accion = Accion.ELEGIR_VARIANTE)
        }

        val agregar = boton(visibles, nodos, "agregar al carrito")
        val comprar = boton(visibles, nodos, "comprar ahora")
        val cantidad = cantidad(nodos)

        // 2. Ropa o calzado sin la talla a la vista (y sin una talla ya elegida en esta ficha)
        if (tallas == null && esRopaOCalzado(objetivo) && memoria["talla"] == null) {
            // Ya se ve la cantidad o el botón: las tallas quedaron un poco más arriba
            return if (cantidad != null || agregar != null || comprar != null) subir(base, nodos, "ml_tallas_arriba")
            else bajar(base, nodos, "ml_tallas_abajo")
        }

        // 3. Todo elegido → confirmar y avanzar (Agregar al carrito antes que Comprar ahora)
        val destino = agregar ?: comprar ?: return bajar(base, nodos, if (tallas == null && esRopaOCalzado(objetivo)) "ml_tallas_abajo" else "ml_producto_bajar")
        val esAgregar = destino === agregar
        val resumen = resumen(variantes)
        val fraseFija = if (esAgregar) "ml_producto_agregar" else "ml_producto_comprar"
        val avisos = if (cantidad != null && cantidad != 1) listOf("ml_cantidad_varias") else emptyList()
        return base.copy(
            estado = EstadoMl.PRODUCTO_LISTO, fraseId = fraseFija, explicacionId = "${fraseFija}_explicacion",
            nodoId = destino.id, caja = destino.caja, accion = Accion.TOCAR,
            plantillaId = if (resumen.isNotBlank()) (if (esAgregar) "ml_confirmar_agregar" else "ml_confirmar_comprar") else null,
            valores = (if (resumen.isNotBlank()) mapOf("elegido" to resumen) else emptyMap()) +
                (if (cantidad != null) mapOf("cantidad" to cantidad.toString()) else emptyMap()),
            avisos = avisos
        )
    }

    /** Pide la talla: la de la persona si la dijo, una sola si es la única, o el grupo completo. */
    private fun pedirTalla(base: Resultado, tallas: Variante, nodos: List<Nodo>, tallaPersona: String?, alto: Int, ancho: Int): Resultado {
        val opciones = tallas.opciones
        val etiqueta = tallas.etiqueta
        if (opciones.isEmpty()) {
            // La etiqueta se ve pero sus botones no: si está muy abajo, bajar un poco; si no, tocar la etiqueta (lista desplegable)
            return if (etiqueta.caja.abajo > alto * 0.75) bajar(base, nodos, "ml_tallas_abajo")
            else base.copy(fraseId = "ml_toca_etiqueta_talla", explicacionId = "ml_elegir_explicacion", nodoId = etiqueta.idClicable ?: etiqueta.id,
                caja = etiqueta.caja, accion = Accion.ELEGIR_VARIANTE)
        }
        val grupo = union(opciones.map { it.caja })!!
        val cortada = base.filaTallas != null || opciones.maxOf { it.caja.derecha } >= ancho - 12
        if (!tallaPersona.isNullOrBlank()) {
            val buscada = tallaPersona.trim().lowercase().replace(',', '.')
            val suya = opciones.firstOrNull { o -> numerosDe(o.texto).any { it.equals(buscada, ignoreCase = true) } }
            if (suya != null) return base.copy(fraseId = "ml_toca_talla", explicacionId = "ml_elegir_explicacion", nodoId = suya.nodo.id,
                caja = suya.caja, plantillaId = "ml_tu_talla_aqui", valores = mapOf("talla" to tallaPersona.trim()), accion = Accion.ELEGIR_VARIANTE)
            return if (cortada) base.copy(fraseId = "ml_mas_tallas", explicacionId = "ml_elegir_explicacion", nodoId = opciones.first().nodo.id,
                caja = grupo, accion = Accion.MAS_TALLAS)
            else base.copy(fraseId = "ml_toca_talla", explicacionId = "ml_elegir_explicacion", nodoId = opciones.first().nodo.id, caja = grupo,
                plantillaId = "ml_tu_talla_no", valores = mapOf("talla" to tallaPersona.trim()), accion = Accion.ELEGIR_VARIANTE)
        }
        if (opciones.size == 1 && !cortada) {
            val unica = opciones.first()
            return base.copy(fraseId = "ml_toca_talla", explicacionId = "ml_elegir_explicacion", nodoId = unica.nodo.id, caja = unica.caja,
                plantillaId = "ml_talla_unica", valores = mapOf("talla" to valorTalla(unica.texto)), accion = Accion.ELEGIR_VARIANTE)
        }
        return base.copy(fraseId = "ml_toca_talla", explicacionId = "ml_elegir_explicacion", nodoId = opciones.first().nodo.id,
            caja = grupo, accion = Accion.ELEGIR_VARIANTE, ofrecerTalla = true)
    }

    private fun bajar(base: Resultado, nodos: List<Nodo>, frase: String): Resultado {
        val desplazable = MotorReglas.principalDesplazable(nodos.filter { it.visible })
        return base.copy(estado = EstadoMl.PRODUCTO_BAJAR, fraseId = frase, explicacionId = "ml_bajar_explicacion",
            nodoId = desplazable?.id, caja = null, accion = Accion.BAJAR)
    }

    private fun subir(base: Resultado, nodos: List<Nodo>, frase: String): Resultado =
        bajar(base, nodos, frase).copy(accion = Accion.SUBIR)

    /** El botón (tocable, visible y del producto, no de la barra de abajo). */
    private fun boton(visibles: List<Nodo>, nodos: List<Nodo>, frase: String): Nodo? {
        val candidatos = visibles.filter { normalizar(it.todo).contains(frase) && !esNavegacion(it, nodos) }
        val n = candidatos.firstOrNull { it.clicable } ?: candidatos.firstOrNull { it.idClicable != null } ?: candidatos.firstOrNull() ?: return null
        return if (n.clicable || n.idClicable == null) n else nodos.firstOrNull { it.id == n.idClicable && it.visible } ?: n
    }

    /**
     * ¿El nodo corresponde a lo que dice la frase y a su bloque? ("talla" → una talla del bloque
     * TALLA; "Agregar al carrito" → ese botón del bloque COMPRA).
     */
    fun coincideConFrase(frase: String, nodo: Nodo, nodos: List<Nodo>): Boolean {
        val f = normalizar(frase)
        val t = normalizar(nodo.todo) + " " + nodos.filter { it.idClicable == nodo.id }.joinToString(" ") { normalizar(it.todo) }
        val bloque = bloqueDe(nodo, nodos)
        return when {
            f.contains("agregar al carrito") -> t.contains("agregar al carrito")
            f.contains("comprar ahora") -> t.contains("comprar ahora")
            f.contains("talla") -> (bloque == null || bloque == Bloque.TALLA) && (esOpcionTalla(t) || t.contains("talla"))
            f.contains("cantidad") -> bloque == null || bloque == Bloque.CANTIDAD
            else -> true
        }
    }
}
